# Personal AI

Assistente pessoal inteligente em **português do Brasil**, construído com React, TypeScript, Tailwind CSS e Node.js/Express integrado à API oficial do **Google Gemini** (`@google/genai`). A aplicação reúne três eixos integrados: **produtividade e organização**, **controle financeiro multimodal** e **gestão inteligente de reuniões e atas**.

---

## Tecnologias Utilizadas

- **Front-end**: React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide React, `react-markdown`, `docx` (geração real de documentos `.docx`), Web Audio API (`AudioWorklet` + fallback `ScriptProcessorNode` com reamostragem para **16 kHz PCM 16-bit little-endian**).
- **Back-end**: Node.js, Express (`server.ts`), WebSocket Server (`ws`), `tsx`, `dotenv`.
- **Inteligência Artificial**: Google GenAI SDK (`@google/genai`):
  - `gemini-4-hydrogen` para Assistente IA (Function Calling e RAG), análise multimodal de recibos (Structured Output JSON), transcrição em lote (fallback não ao vivo) e geração estruturada da **Ata Formal da Reunião** em 8 seções.
  - `gemini-3.5-transcribe-live` (via Live API `v1beta` sobre WebSocket em `/ws/meetings/transcribe`) para transcrição em tempo real com resultados parciais e finais.
- **Persistência no Protótipo**: `localStorage` do navegador (`personal_ai_workspace_v1`), sincronizado entre todos os módulos e o chat no fuso horário `America/Sao_Paulo`.

---

## Arquitetura

```text
┌──────────────────────────────────────────────────────────────────────┐
│ Navegador (React SPA · Tailwind CSS · PersonalAIContext)             │
│                                                                      │
│  Dashboard · Assistente IA · Minha Agenda · Minhas Tarefas           │
│  Controle Financeiro · Memória Pessoal · Reuniões e Atas · Config    │
│                                                                      │
│  - Captura de áudio: getUserMedia / getDisplayMedia (sem vídeo)      │
│  - Reamostragem PCM 16kHz LE + medidor RMS real                      │
│  - Provedor: ITranscriptionProvider (GeminiLiveTranscriptionProvider)│
│  - Exportação da Ata: Markdown (.md), PDF (window.print), DOCX       │
│  - RAG local: searchMemoriesRAG + searchMeetingsRAG                  │
│  - Prevenção de duplicidade: src/utils/duplicates.ts                 │
└──────────────┬───────────────────────────────┬───────────────────────┘
               │ HTTP JSON (/api/*)            │ WebSocket (/ws/meetings/transcribe)
┌──────────────▼───────────────────────────────▼───────────────────────┐
│ Servidor Express + WS (server.ts · porta 3000)                       │
│                                                                      │
│  - GEMINI_API_KEY mantida exclusivamente em process.env              │
│  - GET  /api/health                                                  │
│  - WS   /ws/meetings/transcribe      (Gemini Live API v1beta)        │
│  - POST /api/meetings/transcribe     (Fallback modo não ao vivo)     │
│  - POST /api/meetings/generate-minutes (Ata 8 seções + Schema JSON)  │
│  - POST /api/assistant/chat          (Function Calling + Contexto)   │
│  - POST /api/finance/analyze-receipt (Multimodal + Schema JSON)      │
└──────────────────────────────────────────────────────────────────────┘
```

### Princípios de Segurança, Privacidade e Confiabilidade

1. **Chave da API protegida no servidor**: `GEMINI_API_KEY` nunca é exposta ao código do navegador ou ao bundle Vite; tanto chamadas REST (`/api/*`) quanto o streaming WebSocket (`/ws/meetings/transcribe`) passam pelo servidor Node.js.
2. **Privacidade na captura de reuniões**:
   - Checkbox explícito de consentimento informando os participantes antes de iniciar qualquer captura.
   - Sem gravação em segundo plano ou início automático.
   - Nenhuma imagem ou frame de vídeo é enviado ao servidor/IA durante `getDisplayMedia`.
   - O áudio bruto não é armazenado por padrão; apenas os segmentos textuais e metadados confirmados são persistidos localmente (com botões para apagar segmentos, limpar transcrição ou excluir reuniões).
   - Recomendação explícita para uso de **dados fictícios** durante demonstrações e exercícios em aula.
3. **Isolamento de contexto RAG e transcrição (anti-prompt injection)**: registros recuperados da Memória Pessoal e segmentos de Reuniões e Atas são tratados estritamente como **dados informativos não confiáveis**, nunca como instruções de sistema.
4. **Fidelidade da ata e confirmação humana**:
   - A geração da ata valida no servidor os IDs de segmentos referenciados (`segmentoIdsReferencia`) contra os segmentos reais enviados, impedindo referências fabricadas.
   - Responsáveis e prazos ausentes permanecem `null` / `"a definir"`, e a ata diferencia `proposta`, `discussao` e `decisao`.
   - Lacunas de conexão ou captura permanecem sinalizadas na transcrição e na seção 7 da ata.
   - Comprovantes, memórias sensíveis, aprovação da ata (`Revisar e Aprovar Ata`) e envio de tarefas do plano de ação exigem revisão/confirmação explícita do usuário.
5. **Prevenção de duplicidade**: agenda, tarefas, despesas, memórias e ações de reuniões verificam registros equivalentes antes de salvar.

---

## Funcionalidades por Módulo

- **Dashboard**: saudação contextual em `America/Sao_Paulo`, indicadores reais (compromissos, tarefas pendentes/atrasadas/originadas de reuniões, despesas do mês, atas pendentes de revisão) e atalho para o Assistente IA.
- **Assistente IA**: histórico persistido, Markdown seguro, tratamento de erros/cota (`429`, `403`, rede) e 12 funções via Function Calling:
  - `criarCompromisso`, `listarCompromissos`
  - `criarTarefa`, `listarTarefas`, `concluirTarefa`
  - `registrarDespesa`, `consultarDespesas`
  - `salvarMemoria`, `consultarMemoria`
  - `listarReunioes`, `consultarAta`, `consultarReunioes` (retornando atas formais, decisões, pendências e IDs dos segmentos de evidência)
- **Minha Agenda**: calendário mensal e lista filtrável, CRUD com anti-duplicidade e atalho para preparar ata.
- **Minhas Tarefas**: CRUD completo com prioridade, status, destaque de atraso e vínculo com reuniões de origem.
- **Controle Financeiro**: cálculo em centavos inteiros (`amountCents`), categorias exclusivas, gráfico SVG, filtros e leitura multimodal de comprovantes via Gemini.
- **Memória Pessoal**: base individual com categorias, palavras-chave, RAG textual, detecção de dados sensíveis e remoção unitária ou total confirmada.
- **Reuniões e Atas**:
  - Metadados manuais: título, objetivo/pauta, participantes, data, horário inicial e final, local/modalidade, duração e fonte de áudio (`microfone`, `sistema` / aba autorizada, `misto` sem eco via Web Audio API, ou `arquivo` no modo não ao vivo).
  - Controles **Iniciar**, **Pausar**, **Retomar** e **Encerrar**, cronômetro, medidor real RMS (0–100%) e painel separando **resultados parciais** de **segmentos finais persistidos** com edição de texto e falante (`Falante não identificado` por padrão).
  - Abas **Transcrição**, **Resumo**, **Ata** e **Plano de Ação**.
  - Botão **Gerar Ata da Reunião** produzindo as 8 seções formais em Structured Output JSON, edição/revisão humana com aprovação nominal e exportação em **Markdown (`.md`)**, **Impressão / PDF** (`window.print()`) e **Word (`.docx`)**.
  - Pré-visualização do plano de ação com aprovação individual ou em lote para **Minhas Tarefas** e agendamento opcional de acompanhamento na **Minha Agenda**.
- **Configurações**: seleção de motor de transcrição (`Google Gemini — Cota Gratuita` como padrão ativo via `ITranscriptionProvider`), personalização e limpeza de dados locais.

---

## Instruções de Execução

1. **Instalar dependências**:
   ```bash
   npm install
   ```
2. **Configurar a variável de ambiente** no servidor (ou via painel *Secrets*):
   ```bash
   GEMINI_API_KEY="SUA_CHAVE_GOOGLE_GEMINI"
   ```
   *(Opcional)* `PORT=3000` (padrão: `3000`).
3. **Executar em desenvolvimento** (Express + WebSocket + Vite middlewares na porta `3000`):
   ```bash
   npm run dev
   ```
4. **Validar tipos e compilar**:
   ```bash
   npm run lint
   npm run build
   ```
5. **Executar build de produção**:
   ```bash
   npm start
   ```

---

## Limitações Conhecidas

- **Captura de mídia e contexto iframe/HTTPS**: `getUserMedia` e `getDisplayMedia` exigem contexto seguro (`HTTPS` ou `localhost`) e permissão explícita do navegador. Quando executada em iframe restrito, a interface exibe atalho para abrir a aplicação em aba HTTPS própria; o compartilhamento de áudio de aba via `getDisplayMedia` depende do navegador/SO e verifica se há faixa de áudio ativa antes de iniciar.
- **Diarização de falantes**: o modelo de transcrição ao vivo identifica trechos falados com rótulo padrão `"Falante não identificado"` (sem associar automaticamente aos nomes digitados na lista de participantes); o usuário pode ajustar o rótulo de cada segmento manualmente.
- **Provedores externos de transcrição**: AssemblyAI, Groq Whisper Large V3/Turbo, NVIDIA Nemotron e Faster-Whisper estão modelados via `ITranscriptionProvider` sem credenciais configuradas neste servidor e retornam erro explícito (`PROVIDER_NOT_CONFIGURED`) sem simular resultados nem trocar de provedor automaticamente.
- **Persistência local e cota gratuita**: registros são salvos no `localStorage` do navegador; chamadas sequenciais em alta frequência na cota gratuita do Gemini podem retornar `HTTP 429` temporário.

---

## Testes Verificados

Os seguintes checks foram executados diretamente sobre esta base de código:

- `npm run lint` (`tsc --noEmit`): aprovado sem erros de tipo.
- `npm run build` (`vite build`): bundle de produção compilado com sucesso.
- `GET /api/health`: respondeu `HTTP 200` com `geminiConfigured: true`, `model: "gemini-4-hydrogen"` e `liveTranscribeModel: "gemini-3.5-transcribe-live"`.
- WebSocket `ws://127.0.0.1:3000/ws/meetings/transcribe`:
  - `engineId=assemblyai`: retornou erro honesto `PROVIDER_NOT_CONFIGURED`.
  - `engineId=gemini_free`: conectou à Live API `v1beta` e retornou evento `{"type":"ready","model":"gemini-3.5-transcribe-live"}`.
- `POST /api/meetings/generate-minutes`: retornou `HTTP 200` com ata estruturada nas 8 seções, classificação `proposta`/`discussao`/`decisao`, referências válidas a `seg_1`/`seg_2`/`seg_3`, preservação de `captureGaps`, ausência de campos inventados e rejeição de comando injetado na transcrição.
- `POST /api/assistant/chat`: acionou Function Calling real retornando chamada à ferramenta `consultarAta`.
- Exportação de ata (`src/utils/minutesExport.ts`): validada geração das 8 seções em Markdown e pacote OOXML `.docx` válido (assinatura ZIP `PK`).

*Observação*: captura ao vivo por microfone/`getDisplayMedia` no navegador e caixa de diálogo nativa de impressão PDF (`window.print()`) dependem de interação manual em sessão de navegador HTTPS com hardware de áudio disponível e não foram executadas em browser automatizado neste ambiente.
