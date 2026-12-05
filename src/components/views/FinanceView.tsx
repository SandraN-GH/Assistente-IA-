import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FileImage,
  Loader2,
  Pencil,
  PieChart,
  Plus,
  Receipt,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import { usePersonalAI } from '../../context/PersonalAIContext';
import {
  ExpenseCategory,
  ExtractedReceiptData,
  FinanceEntry,
  PaymentMethod,
} from '../../types/app';
import {
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  formatCentsBRL,
  formatMonthLabelPtBR,
  formatShortDatePtBR,
  getCurrentMonthPrefix,
  getTodayYMD,
  isValidYMD,
  parseMoneyToCents,
} from '../../utils/formatters';
import { findDuplicateFinanceEntry } from '../../utils/duplicates';
import { EmptyState } from '../common/EmptyState';

interface CategoryVisualMeta {
  color: string;
  dotClass: string;
  barClass: string;
}

const CATEGORY_VISUALS: Record<ExpenseCategory, CategoryVisualMeta> = {
  Alimentação: {
    color: '#3B82F6',
    dotClass: 'bg-blue-500',
    barClass: 'bg-blue-500',
  },
  Transporte: {
    color: '#8B5CF6',
    dotClass: 'bg-violet-500',
    barClass: 'bg-violet-500',
  },
  Moradia: {
    color: '#10B981',
    dotClass: 'bg-emerald-500',
    barClass: 'bg-emerald-500',
  },
  Lazer: {
    color: '#F59E0B',
    dotClass: 'bg-amber-500',
    barClass: 'bg-amber-500',
  },
  Estudos: {
    color: '#06B6D4',
    dotClass: 'bg-cyan-500',
    barClass: 'bg-cyan-500',
  },
  Outros: {
    color: '#64748B',
    dotClass: 'bg-slate-500',
    barClass: 'bg-slate-500',
  },
};

interface StagedReceiptImage {
  previewUrl: string;
  base64: string;
  mimeType: string;
  fileName: string;
  sizeBytes: number;
}

const SUPPORTED_UPLOAD_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

async function prepareImageForUpload(
  file: File
): Promise<{ base64: string; mimeType: string; previewUrl: string }> {
  const rawMime = (file.type || '').toLowerCase();
  const inferredMime = rawMime
    ? rawMime
    : file.name.toLowerCase().endsWith('.heic')
    ? 'image/heic'
    : file.name.toLowerCase().endsWith('.heif')
    ? 'image/heif'
    : file.name.toLowerCase().endsWith('.png')
    ? 'image/png'
    : file.name.toLowerCase().endsWith('.webp')
    ? 'image/webp'
    : 'image/jpeg';

  if (!SUPPORTED_UPLOAD_MIMES.has(inferredMime)) {
    throw new Error('Formato não suportado. Selecione uma imagem JPEG, PNG, WebP ou HEIC.');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Falha ao ler o arquivo de imagem.'));
      }
    };
    reader.onerror = () => reject(new Error('Falha ao ler o arquivo de imagem.'));
    reader.readAsDataURL(file);
  });

  // For HEIC/HEIF that canvas may not decode in all browsers, keep original within 6 MB limit
  if (inferredMime === 'image/heic' || inferredMime === 'image/heif') {
    const base64 = dataUrl.replace(/^data:[^;]+;base64,/, '');
    if (base64.length > 7_800_000) {
      throw new Error('A imagem HEIC excede o limite de 6 MB.');
    }
    return { base64, mimeType: inferredMime, previewUrl: dataUrl };
  }

  // Resize JPEG/PNG/WebP in memory if oversized to avoid sending unnecessary payload bytes
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Não foi possível decodificar a imagem.'));
      el.src = dataUrl;
    });

    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const targetW = Math.max(1, Math.round(img.width * scale));
    const targetH = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      const fallbackBase64 = dataUrl.replace(/^data:[^;]+;base64,/, '');
      return { base64: fallbackBase64, mimeType: inferredMime, previewUrl: dataUrl };
    }

    ctx.drawImage(img, 0, 0, targetW, targetH);
    const outMime = inferredMime === 'image/png' && file.size <= 1_500_000 ? 'image/png' : 'image/jpeg';
    const compressedDataUrl = canvas.toDataURL(outMime, 0.85);
    const base64 = compressedDataUrl.replace(/^data:[^;]+;base64,/, '');
    if (base64.length > 7_800_000) {
      throw new Error('A imagem processada excede o limite permitido de 6 MB.');
    }
    return { base64, mimeType: outMime, previewUrl: compressedDataUrl };
  } catch {
    const fallbackBase64 = dataUrl.replace(/^data:[^;]+;base64,/, '');
    if (fallbackBase64.length > 7_800_000) {
      throw new Error('A imagem selecionada excede o limite de 6 MB.');
    }
    return { base64: fallbackBase64, mimeType: inferredMime, previewUrl: dataUrl };
  }
}

export function FinanceView() {
  const {
    financeEntries,
    createFinanceEntry,
    updateFinanceEntry,
    deleteFinanceEntry,
  } = usePersonalAI();

  const currentMonth = getCurrentMonthPrefix();
  const todayYmd = getTodayYMD();

  // Filters
  const [monthFilter, setMonthFilter] = useState<string>(currentMonth);
  const [categoryFilter, setCategoryFilter] = useState<'todas' | ExpenseCategory>('todas');
  const [searchQuery, setSearchQuery] = useState('');

  // Manual / Edit / Receipt confirmation form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [description, setDescription] = useState('');
  const [establishment, setEstablishment] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [date, setDate] = useState(todayYmd);
  const [category, setCategory] = useState<ExpenseCategory>('Alimentação');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Pix');
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  // Inline deletion confirmation
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Multimodal receipt upload & camera capture state (ephemeral, never persisted)
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);

  const [cameraSupported] = useState<boolean>(() =>
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function')
  );
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [stagedReceipt, setStagedReceipt] = useState<StagedReceiptImage | null>(null);
  const [analyzingReceipt, setAnalyzingReceipt] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const [extractedConfirmation, setExtractedConfirmation] =
    useState<ExtractedReceiptData | null>(null);

  const stopCameraStream = () => {
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((track) => track.stop());
      cameraStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraOpen(false);
  };

  useEffect(() => {
    return () => {
      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((track) => track.stop());
        cameraStreamRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (cameraOpen && videoRef.current && cameraStreamRef.current) {
      videoRef.current.srcObject = cameraStreamRef.current;
    }
  }, [cameraOpen]);

  // Distinct available months from registered expenses + current month
  const availableMonths = useMemo(() => {
    const set = new Set<string>([currentMonth]);
    for (const entry of financeEntries) {
      if (/^\d{4}-\d{2}/.test(entry.date)) {
        set.add(entry.date.slice(0, 7));
      }
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [financeEntries, currentMonth]);

  // Filtered entries
  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...financeEntries]
      .filter((entry) => {
        if (monthFilter !== 'todos' && !entry.date.startsWith(monthFilter)) {
          return false;
        }
        if (categoryFilter !== 'todas' && entry.category !== categoryFilter) {
          return false;
        }
        if (q) {
          const hay = `${entry.id} ${entry.description} ${entry.establishment} ${entry.category} ${entry.paymentMethod}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }, [financeEntries, monthFilter, categoryFilter, searchQuery]);

  // All monetary totals computed strictly in integer cents from real registered records
  const analytics = useMemo(() => {
    const filteredTotalCents = filteredEntries.reduce((sum, e) => sum + e.amountCents, 0);
    const currentMonthTotalCents = financeEntries
      .filter((e) => e.date.startsWith(currentMonth))
      .reduce((sum, e) => sum + e.amountCents, 0);

    const byCategoryMap = new Map<ExpenseCategory, number>();
    for (const cat of EXPENSE_CATEGORIES) {
      byCategoryMap.set(cat, 0);
    }
    for (const entry of filteredEntries) {
      byCategoryMap.set(
        entry.category,
        (byCategoryMap.get(entry.category) ?? 0) + entry.amountCents
      );
    }

    const breakdown = EXPENSE_CATEGORIES.map((cat) => {
      const cents = byCategoryMap.get(cat) ?? 0;
      const pct =
        filteredTotalCents > 0 ? Math.round((cents / filteredTotalCents) * 1000) / 10 : 0;
      return {
        category: cat,
        cents,
        pct,
        visual: CATEGORY_VISUALS[cat],
      };
    }).sort((a, b) => b.cents - a.cents);

    const topCategory =
      breakdown[0] && breakdown[0].cents > 0 ? breakdown[0] : null;

    return {
      filteredTotalCents,
      currentMonthTotalCents,
      breakdown,
      topCategory,
    };
  }, [filteredEntries, financeEntries, currentMonth]);

  // SVG Donut geometry computed directly from integer cents
  const donutSegments = useMemo(() => {
    if (analytics.filteredTotalCents <= 0) return [];
    const radius = 54;
    const circumference = 2 * Math.PI * radius;
    let accumulatedOffset = 0;

    return analytics.breakdown
      .filter((item) => item.cents > 0)
      .map((item) => {
        const fraction = item.cents / analytics.filteredTotalCents;
        const dashLength = fraction * circumference;
        const segment = {
          category: item.category,
          color: item.visual.color,
          dashArray: `${dashLength} ${circumference - dashLength}`,
          dashOffset: -accumulatedOffset,
        };
        accumulatedOffset += dashLength;
        return segment;
      });
  }, [analytics]);

  const resetForm = () => {
    setEditingId(null);
    setDescription('');
    setEstablishment('');
    setAmountInput('');
    setDate(getTodayYMD());
    setCategory('Alimentação');
    setPaymentMethod('Pix');
    setFormError(null);
    setExtractedConfirmation(null);
  };

  const handleStartEdit = (entry: FinanceEntry) => {
    setEditingId(entry.id);
    setExtractedConfirmation(null);
    setDescription(entry.description);
    setEstablishment(entry.establishment);
    setAmountInput((entry.amountCents / 100).toFixed(2).replace('.', ','));
    setDate(entry.date);
    setCategory(entry.category);
    setPaymentMethod(entry.paymentMethod);
    setFormError(null);
    setFormSuccess(null);
    setConfirmDeleteId(null);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    const trimmedDesc = description.trim();
    const trimmedEstab = establishment.trim() || 'Não informado';
    const amountCents = parseMoneyToCents(amountInput);

    if (!trimmedDesc) {
      setFormError('Informe a descrição da despesa.');
      return;
    }
    if (amountCents === null || amountCents <= 0) {
      setFormError('Informe um valor válido maior que R$ 0,00.');
      return;
    }
    if (!isValidYMD(date)) {
      setFormError('Informe uma data válida.');
      return;
    }

    const duplicate = findDuplicateFinanceEntry(
      financeEntries,
      {
        description: trimmedDesc,
        establishment: trimmedEstab,
        amountCents,
        date,
        category,
      },
      editingId ?? undefined
    );

    if (duplicate) {
      setFormError(
        `Despesa duplicada evitada: "${duplicate.description}" (${formatCentsBRL(
          duplicate.amountCents
        )} em ${formatShortDatePtBR(duplicate.date)}) já está registrada (${duplicate.id}).`
      );
      return;
    }

    if (editingId) {
      updateFinanceEntry(editingId, {
        description: trimmedDesc,
        establishment: trimmedEstab,
        amountCents,
        date,
        category,
        paymentMethod,
      });
      setFormSuccess('Despesa atualizada com sucesso.');
      resetForm();
    } else {
      const created = createFinanceEntry({
        description: trimmedDesc,
        establishment: trimmedEstab,
        amountCents,
        date,
        category,
        paymentMethod,
      });
      const wasConfirmation = Boolean(extractedConfirmation);
      resetForm();
      setFormSuccess(
        wasConfirmation
          ? `Comprovante confirmado e salvo (${created.id}) por ${formatCentsBRL(created.amountCents)}.`
          : `Despesa registrada (${created.id}) por ${formatCentsBRL(created.amountCents)}.`
      );
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setReceiptError(null);
    setCameraError(null);
    setFormSuccess(null);

    try {
      const prepared = await prepareImageForUpload(file);
      setStagedReceipt({
        previewUrl: prepared.previewUrl,
        base64: prepared.base64,
        mimeType: prepared.mimeType,
        fileName: file.name,
        sizeBytes: file.size,
      });
    } catch (err) {
      setReceiptError(
        err instanceof Error ? err.message : 'Não foi possível preparar a imagem selecionada.'
      );
    }
  };

  const handleOpenCamera = async () => {
    setCameraError(null);
    setReceiptError(null);

    if (!cameraSupported) {
      setCameraError('A captura por câmera não é suportada neste navegador ou dispositivo.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      cameraStreamRef.current = stream;
      setCameraOpen(true);
    } catch {
      setCameraError(
        'Não foi possível acessar a câmera. Verifique as permissões do navegador ou envie uma foto do comprovante.'
      );
    }
  };

  const handleCaptureCameraFrame = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setCameraError('A câmera ainda está inicializando. Tente novamente em instantes.');
      return;
    }

    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.max(1, Math.round(video.videoWidth * scale));
    const height = Math.max(1, Math.round(video.videoHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setCameraError('Falha ao capturar o quadro da câmera.');
      return;
    }

    ctx.drawImage(video, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    const base64 = dataUrl.replace(/^data:[^;]+;base64,/, '');

    stopCameraStream();
    setStagedReceipt({
      previewUrl: dataUrl,
      base64,
      mimeType: 'image/jpeg',
      fileName: `captura_${getTodayYMD()}.jpg`,
      sizeBytes: Math.round((base64.length * 3) / 4),
    });
  };

  const handleDiscardReceipt = () => {
    setStagedReceipt(null);
    setReceiptError(null);
  };

  const handleAnalyzeReceiptWithGemini = async () => {
    if (!stagedReceipt || analyzingReceipt) return;
    setAnalyzingReceipt(true);
    setReceiptError(null);
    setFormError(null);
    setFormSuccess(null);

    try {
      const response = await fetch('/api/finance/analyze-receipt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: stagedReceipt.base64,
          mimeType: stagedReceipt.mimeType,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        extracted?: ExtractedReceiptData;
        message?: string;
      };

      if (!response.ok || !data.extracted) {
        setReceiptError(
          data.message ||
            'Não foi possível analisar o comprovante no momento. Tente novamente ou preencha manualmente.'
        );
        return;
      }

      const ext = data.extracted;
      // Discard temporary image from memory immediately after extraction (never persisted)
      setStagedReceipt(null);

      // Populate confirmation form strictly with returned values; keep missing fields empty for user verification
      setEditingId(null);
      setExtractedConfirmation(ext);
      setDescription(ext.descricao ?? '');
      setEstablishment(ext.estabelecimento ?? '');
      setAmountInput(
        typeof ext.valorTotal === 'number' && ext.valorTotal > 0
          ? ext.valorTotal.toFixed(2).replace('.', ',')
          : ''
      );
      setDate(ext.data ?? '');
      setCategory(ext.categoria ?? 'Outros');
      setPaymentMethod(ext.formaPagamento ?? 'Outros');
    } catch {
      setReceiptError(
        'Erro de conexão ao enviar o comprovante para análise. Verifique o servidor e tente novamente.'
      );
    } finally {
      setAnalyzingReceipt(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Strip (Integer Cents Precision) */}
      <section
        aria-label="Resumo financeiro"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <div className="rounded-xl border border-white/[0.08] bg-[#0D111A] p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-400">
              {monthFilter === 'todos'
                ? 'Total (todos os meses)'
                : `Total em ${formatMonthLabelPtBR(monthFilter)}`}
            </span>
            <Wallet className="h-4 w-4 text-blue-400 shrink-0" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono-tabular text-2xl font-semibold text-slate-50">
            {formatCentsBRL(analytics.filteredTotalCents)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {categoryFilter === 'todas'
              ? 'Todas as categorias'
              : `Categoria: ${categoryFilter}`}
          </p>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#0D111A] p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-400">Gastos do mês atual</span>
            <Receipt className="h-4 w-4 text-violet-400 shrink-0" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono-tabular text-2xl font-semibold text-slate-50">
            {formatCentsBRL(analytics.currentMonthTotalCents)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {formatMonthLabelPtBR(currentMonth)}
          </p>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#0D111A] p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-400">Maior categoria no filtro</span>
            <PieChart className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
          </div>
          <p className="mt-2 truncate text-xl font-semibold text-slate-50">
            {analytics.topCategory ? analytics.topCategory.category : '—'}
          </p>
          <p className="mt-1 font-mono-tabular text-xs text-slate-500">
            {analytics.topCategory
              ? `${formatCentsBRL(analytics.topCategory.cents)} (${analytics.topCategory.pct}%)`
              : 'Sem despesas no filtro'}
          </p>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#0D111A] p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-400">Lançamentos exibidos</span>
            <Sparkles className="h-4 w-4 text-blue-400 shrink-0" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono-tabular text-2xl font-semibold text-slate-50">
            {filteredEntries.length}
          </p>
          <p className="mt-1 font-mono-tabular text-xs text-slate-500">
            {financeEntries.length} no histórico total
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
        {/* Left Column: Multimodal Receipt Reader + Expense Form */}
        <div className="xl:col-span-5 space-y-6">
          {/* Receipt / Camera Capture Card */}
          <section className="rounded-xl border border-white/[0.08] bg-[#0D111A] p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-100">
                  Leitura de comprovante com Gemini
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  Envie uma imagem ou capture pela câmera para extrair estabelecimento, valor, data e categoria para confirmação.
                </p>
              </div>
              <Sparkles className="h-4 w-4 shrink-0 text-violet-400 mt-1" aria-hidden="true" />
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif"
              onChange={handleFileChange}
              className="hidden"
              aria-label="Selecionar imagem de comprovante ou recibo"
            />

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={analyzingReceipt}
                className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-white/[0.1] bg-[#121826] px-3 py-2 text-xs font-medium text-slate-100 transition-colors hover:border-blue-500/40 hover:bg-[#172033] disabled:opacity-50"
              >
                <Upload className="h-4 w-4 text-blue-400 shrink-0" aria-hidden="true" />
                <span>Enviar comprovante</span>
              </button>

              <button
                type="button"
                onClick={() => (cameraOpen ? stopCameraStream() : void handleOpenCamera())}
                disabled={analyzingReceipt || !cameraSupported}
                title={
                  cameraSupported
                    ? 'Capturar comprovante pela câmera do dispositivo'
                    : 'Câmera não suportada neste dispositivo/navegador'
                }
                className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-white/[0.1] bg-[#121826] px-3 py-2 text-xs font-medium text-slate-100 transition-colors hover:border-violet-500/40 hover:bg-[#172033] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Camera className="h-4 w-4 text-violet-400 shrink-0" aria-hidden="true" />
                <span>
                  {cameraOpen
                    ? 'Fechar câmera'
                    : cameraSupported
                    ? 'Usar câmera'
                    : 'Câmera indisponível'}
                </span>
              </button>
            </div>

            {/* Live Device Camera Preview */}
            {cameraOpen ? (
              <div className="space-y-3 rounded-lg border border-violet-500/30 bg-[#080B12] p-3">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full max-h-64 rounded-md bg-black object-contain"
                />
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={stopCameraStream}
                    className="rounded-lg border border-white/[0.1] bg-[#121826] px-3 py-2 text-xs font-medium text-slate-300 hover:text-white"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleCaptureCameraFrame}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-violet-500"
                  >
                    <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Capturar imagem</span>
                  </button>
                </div>
              </div>
            ) : null}

            {/* Staged Image Preview (not sent until user confirms action, discarded right after) */}
            {stagedReceipt ? (
              <div className="space-y-3 rounded-lg border border-blue-500/30 bg-[#080B12] p-3.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileImage className="h-4 w-4 shrink-0 text-blue-400" aria-hidden="true" />
                    <span className="truncate font-medium text-slate-200">
                      {stagedReceipt.fileName}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleDiscardReceipt}
                    disabled={analyzingReceipt}
                    aria-label="Descartar imagem selecionada"
                    className="rounded p-1 text-slate-400 hover:bg-white/[0.06] hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                {stagedReceipt.mimeType === 'image/heic' ||
                stagedReceipt.mimeType === 'image/heif' ? (
                  <p className="rounded-md border border-white/[0.08] bg-[#0D111A] px-3 py-4 text-center text-xs text-slate-400">
                    Arquivo HEIC pronto para análise pelo Gemini multimodal.
                  </p>
                ) : (
                  <img
                    src={stagedReceipt.previewUrl}
                    alt="Pré-visualização temporária do comprovante"
                    className="max-h-52 w-full rounded-md border border-white/[0.06] bg-black/50 object-contain"
                  />
                )}

                <p className="text-[11px] leading-relaxed text-slate-400">
                  Privacidade: a imagem permanece apenas em memória temporária e será descartada automaticamente após a extração, sem armazenamento no navegador ou servidor.
                </p>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={handleDiscardReceipt}
                    disabled={analyzingReceipt}
                    className="rounded-lg border border-white/[0.1] bg-[#121826] px-3 py-2 text-xs font-medium text-slate-300 hover:text-white"
                  >
                    Descartar
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleAnalyzeReceiptWithGemini()}
                    disabled={analyzingReceipt}
                    className="inline-flex min-h-[38px] items-center gap-2 rounded-lg bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-2 text-xs font-medium text-white hover:opacity-95 disabled:opacity-60"
                  >
                    {analyzingReceipt ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        <span>Analisando com Gemini...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Extrair dados do comprovante</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            ) : null}

            {cameraError ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-950/20 px-3 py-2.5 text-xs text-amber-200"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <span>{cameraError}</span>
              </div>
            ) : null}

            {receiptError ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-500/35 bg-red-950/25 px-3 py-2.5 text-xs text-red-200"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                <span>{receiptError}</span>
              </div>
            ) : null}
          </section>

          {/* Expense Form (Manual / Edit / Gemini Extraction Confirmation) */}
          <section
            className={`rounded-xl border bg-[#0D111A] p-6 space-y-5 ${
              extractedConfirmation
                ? 'border-violet-500/45'
                : 'border-white/[0.08]'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-100">
                  {extractedConfirmation
                    ? 'Confirmar dados extraídos'
                    : editingId
                    ? 'Editar despesa'
                    : 'Nova despesa'}
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  {extractedConfirmation
                    ? 'Revise e corrija os dados identificados antes de salvar. Campos não identificados aparecem sinalizados.'
                    : editingId
                    ? `Editando lançamento ${editingId}.`
                    : 'Cadastre manualmente ou use a leitura de comprovante acima.'}
                </p>
              </div>
              {(editingId || extractedConfirmation) ? (
                <button
                  type="button"
                  onClick={resetForm}
                  aria-label="Cancelar edição ou confirmação"
                  className="rounded-lg border border-white/[0.08] bg-[#121826] p-1.5 text-slate-400 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              ) : null}
            </div>

            {/* Extraction Audit Banner */}
            {extractedConfirmation ? (
              <div className="rounded-lg border border-violet-500/30 bg-violet-950/20 p-3.5 text-xs space-y-2">
                <p className="font-semibold text-violet-200">
                  Resultado da extração multimodal
                </p>
                <ul className="grid grid-cols-1 gap-1 text-[11px] text-slate-300 sm:grid-cols-2">
                  <li>
                    Estabelecimento:{' '}
                    <span
                      className={
                        extractedConfirmation.estabelecimento
                          ? 'text-emerald-300'
                          : 'text-amber-300'
                      }
                    >
                      {extractedConfirmation.estabelecimento ? 'Identificado' : 'Não identificado'}
                    </span>
                  </li>
                  <li>
                    Valor total:{' '}
                    <span
                      className={
                        extractedConfirmation.valorTotal !== null
                          ? 'text-emerald-300'
                          : 'text-amber-300'
                      }
                    >
                      {extractedConfirmation.valorTotal !== null
                        ? 'Identificado'
                        : 'Não identificado'}
                    </span>
                  </li>
                  <li>
                    Data:{' '}
                    <span
                      className={
                        extractedConfirmation.data ? 'text-emerald-300' : 'text-amber-300'
                      }
                    >
                      {extractedConfirmation.data ? 'Identificada' : 'Não identificada'}
                    </span>
                  </li>
                  <li>
                    Pagamento:{' '}
                    <span
                      className={
                        extractedConfirmation.formaPagamento
                          ? 'text-emerald-300'
                          : 'text-amber-300'
                      }
                    >
                      {extractedConfirmation.formaPagamento
                        ? extractedConfirmation.formaPagamento
                        : 'Não identificado'}
                    </span>
                  </li>
                </ul>
              </div>
            ) : null}

            {formError ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-500/35 bg-red-950/25 px-3 py-2.5 text-xs text-red-200"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                <span>{formError}</span>
              </div>
            ) : null}

            {formSuccess ? (
              <div
                role="status"
                className="flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-950/20 px-3 py-2.5 text-xs text-emerald-200"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>{formSuccess}</span>
              </div>
            ) : null}

            <form onSubmit={handleFormSubmit} className="space-y-4">
              <div>
                <label htmlFor="fin-desc" className="block text-xs font-medium text-slate-300">
                  Descrição *
                </label>
                <input
                  id="fin-desc"
                  type="text"
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ex: Almoço executivo, Abastecimento, Curso React"
                  className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="fin-estab" className="block text-xs font-medium text-slate-300">
                  Estabelecimento
                </label>
                <input
                  id="fin-estab"
                  type="text"
                  value={establishment}
                  onChange={(e) => setEstablishment(e.target.value)}
                  placeholder="Ex: Mercado Central, Posto Ipiranga"
                  className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="fin-amount" className="block text-xs font-medium text-slate-300">
                    Valor (R$) *
                  </label>
                  <input
                    id="fin-amount"
                    type="text"
                    inputMode="decimal"
                    required
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    placeholder="0,00"
                    className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2.5 font-mono-tabular text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="fin-date" className="block text-xs font-medium text-slate-300">
                    Data *
                  </label>
                  <input
                    id="fin-date"
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2.5 text-sm text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="fin-cat" className="block text-xs font-medium text-slate-300">
                    Categoria *
                  </label>
                  <select
                    id="fin-cat"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                    className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2.5 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
                  >
                    {EXPENSE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="fin-pay" className="block text-xs font-medium text-slate-300">
                    Forma de pagamento *
                  </label>
                  <select
                    id="fin-pay"
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2.5 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
                  >
                    {PAYMENT_METHODS.map((pm) => (
                      <option key={pm} value={pm}>
                        {pm}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="submit"
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                >
                  {extractedConfirmation ? (
                    <>
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      <span>Confirmar e salvar despesa</span>
                    </>
                  ) : editingId ? (
                    <>
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      <span>Salvar alterações</span>
                    </>
                  ) : (
                    <>
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      <span>Registrar despesa</span>
                    </>
                  )}
                </button>

                {editingId || extractedConfirmation ? (
                  <button
                    type="button"
                    onClick={resetForm}
                    className="inline-flex min-h-[42px] items-center justify-center rounded-lg border border-white/[0.1] bg-[#121826] px-4 py-2 text-xs font-medium text-slate-300 hover:text-white"
                  >
                    Cancelar
                  </button>
                ) : null}
              </div>
            </form>
          </section>
        </div>

        {/* Right Column: Category Breakdown Chart + Filters & Ledger */}
        <div className="xl:col-span-7 space-y-6">
          {/* Category Expenses Chart */}
          <section className="rounded-xl border border-white/[0.08] bg-[#0D111A] p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-100">
                  Despesas por categoria
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Distribuição real em reais baseada nos lançamentos filtrados
                </p>
              </div>
              <span className="font-mono-tabular text-xs font-semibold text-blue-300">
                Total: {formatCentsBRL(analytics.filteredTotalCents)}
              </span>
            </div>

            {analytics.filteredTotalCents === 0 ? (
              <EmptyState
                icon={PieChart}
                title="Sem gastos para exibir no gráfico"
                description="Cadastre uma despesa manual, envie um comprovante ou ajuste os filtros de mês e categoria."
              />
            ) : (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-12 items-center">
                {/* Donut Chart */}
                <div className="md:col-span-5 flex items-center justify-center">
                  <div className="relative flex h-44 w-44 items-center justify-center">
                    <svg
                      viewBox="0 0 140 140"
                      className="h-44 w-44 -rotate-90"
                      role="img"
                      aria-label="Gráfico de despesas por categoria"
                    >
                      <circle
                        cx="70"
                        cy="70"
                        r="54"
                        fill="transparent"
                        stroke="rgba(255,255,255,0.06)"
                        strokeWidth="16"
                      />
                      {donutSegments.map((seg) => (
                        <circle
                          key={seg.category}
                          cx="70"
                          cy="70"
                          r="54"
                          fill="transparent"
                          stroke={seg.color}
                          strokeWidth="16"
                          strokeDasharray={seg.dashArray}
                          strokeDashoffset={seg.dashOffset}
                        />
                      ))}
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4">
                      <span className="text-[11px] text-slate-400">Total filtrado</span>
                      <span className="mt-0.5 font-mono-tabular text-sm font-semibold text-slate-50">
                        {formatCentsBRL(analytics.filteredTotalCents)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Category Bars */}
                <div className="md:col-span-7 space-y-3">
                  {analytics.breakdown.map((item) => (
                    <div key={item.category} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`h-2.5 w-2.5 rounded-full shrink-0 ${item.visual.dotClass}`}
                            aria-hidden="true"
                          />
                          <span className="truncate font-medium text-slate-200">
                            {item.category}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 font-mono-tabular whitespace-nowrap shrink-0">
                          <span className="text-slate-100 font-medium">
                            {formatCentsBRL(item.cents)}
                          </span>
                          <span className="text-slate-500 w-12 text-right">
                            {item.pct.toFixed(1)}%
                          </span>
                        </div>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.06]">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${item.visual.barClass}`}
                          style={{ width: `${Math.min(100, item.pct)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Filters & Transaction History */}
          <section className="rounded-xl border border-white/[0.08] bg-[#0D111A] p-6 space-y-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-white/[0.06] pb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-100">
                  Histórico de lançamentos
                </h2>
                <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
                  {filteredEntries.length} despesa(s) exibida(s)
                </p>
              </div>

              {monthFilter !== 'todos' || categoryFilter !== 'todas' || searchQuery ? (
                <button
                  type="button"
                  onClick={() => {
                    setMonthFilter('todos');
                    setCategoryFilter('todas');
                    setSearchQuery('');
                  }}
                  className="text-xs font-medium text-blue-400 hover:text-blue-300 self-start sm:self-center"
                >
                  Limpar filtros
                </button>
              ) : null}
            </div>

            {/* Filter Controls */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="filter-month" className="block text-[11px] font-medium text-slate-400">
                  Mês
                </label>
                <select
                  id="filter-month"
                  value={monthFilter}
                  onChange={(e) => setMonthFilter(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  <option value="todos">Todos os meses</option>
                  {availableMonths.map((ym) => (
                    <option key={ym} value={ym}>
                      {formatMonthLabelPtBR(ym)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="filter-category" className="block text-[11px] font-medium text-slate-400">
                  Categoria
                </label>
                <select
                  id="filter-category"
                  value={categoryFilter}
                  onChange={(e) =>
                    setCategoryFilter(e.target.value as 'todas' | ExpenseCategory)
                  }
                  className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#080B12] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  <option value="todas">Todas as categorias</option>
                  {EXPENSE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="filter-search" className="block text-[11px] font-medium text-slate-400">
                  Buscar
                </label>
                <div className="relative mt-1">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-500"
                    aria-hidden="true"
                  />
                  <input
                    id="filter-search"
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Descrição, local ou ID..."
                    className="w-full rounded-lg border border-white/[0.1] bg-[#080B12] pl-8 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {filteredEntries.length === 0 ? (
              <EmptyState
                icon={Wallet}
                title="Nenhuma despesa encontrada"
                description="Nenhuma despesa corresponde aos filtros atuais. Cadastre um novo gasto ao lado ou altere o filtro de mês."
              />
            ) : (
              <div className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.06] bg-[#090C13]">
                {filteredEntries.map((entry) => {
                  const visual = CATEGORY_VISUALS[entry.category];
                  const isConfirmingDelete = confirmDeleteId === entry.id;
                  return (
                    <div
                      key={entry.id}
                      className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between hover:bg-white/[0.02]"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`h-2 w-2 rounded-full shrink-0 ${visual.dotClass}`}
                            aria-hidden="true"
                          />
                          <p className="truncate text-sm font-medium text-slate-100">
                            {entry.description}
                          </p>
                          <span className="font-mono-tabular text-[11px] text-slate-500">
                            {entry.id}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400">
                          <span>{entry.establishment}</span>
                          <span aria-hidden="true"> · </span>
                          <span className="text-slate-300">{entry.category}</span>
                          <span aria-hidden="true"> · </span>
                          <span>{entry.paymentMethod}</span>
                          <span aria-hidden="true"> · </span>
                          <span className="tabular-nums">{formatShortDatePtBR(entry.date)}</span>
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-3 sm:justify-end shrink-0">
                        <span className="font-mono-tabular text-sm font-semibold text-slate-100 whitespace-nowrap">
                          {formatCentsBRL(entry.amountCents)}
                        </span>

                        {isConfirmingDelete ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-md border border-white/[0.1] bg-[#121826] px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:text-white"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                deleteFinanceEntry(entry.id);
                                if (editingId === entry.id) resetForm();
                                setConfirmDeleteId(null);
                              }}
                              className="rounded-md bg-red-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-red-500"
                            >
                              Confirmar exclusão
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleStartEdit(entry)}
                              aria-label={`Editar despesa ${entry.description}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/[0.08] bg-[#121826] text-slate-400 hover:border-blue-500/40 hover:text-blue-300"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(entry.id)}
                              aria-label={`Excluir despesa ${entry.description}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/[0.08] bg-[#121826] text-slate-400 hover:border-red-500/40 hover:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
