# LocalChat

LocalChat is a fast, privacy-first, and zero-cost AI chat interface that keeps all your conversations securely on your local machine. By eliminating cloud dependencies, it ensures your data remains completely private while providing a robust, modern chat experience powered by your preferred local language models.

<!-- SCREENSHOT HERE -->

## Features

- Auto-discovery of locally installed models across multiple runtimes
- Real-time streaming responses
- Persistent conversation history stored locally
- Message regeneration and dynamic response cancellation
- Per-conversation configuration (temperature, top-p, context length, max tokens)
- Native support for reasoning/thinking models with a dedicated toggle
- Multi-runtime support (Ollama, LM Studio, llama.cpp, GPT4All, and text-generation-webui)

## Tech Stack

- **Framework:** Next.js (App Router)
- **Styling:** Tailwind CSS
- **Database:** SQLite
- **ORM:** Prisma
- **Language:** TypeScript

## Getting Started

Follow these steps to get LocalChat running on your machine:

1. **Install a Local Runtime (e.g., Ollama)**
   Download and install Ollama from `https://ollama.com`. Alternatively, you can use LM Studio or llama.cpp.

2. **Pull a Model**
   Open your terminal and pull a model of your choice (if using Ollama):
   ```bash
   ollama run qwen2.5:7b
   ```

3. **Clone the Repository**
   ```bash
   git clone <repository-url>
   cd Localchat
   ```

4. **Install Dependencies**
   ```bash
   npm install
   ```

5. **Setup the Database**
   Initialize the SQLite database and generate the Prisma client:
   ```bash
   npx prisma db push
   npx prisma generate
   ```

6. **Start the Development Server**
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000` in your browser to start chatting.

## Architecture

Frontend (React Components) -> API Routes (Next.js) -> ProviderManager & Adapters -> Local LLM Runtime -> SQLite (via Prisma)

## Roadmap

- File upload and RAG (Retrieval-Augmented Generation) support
- Agentic tool calling and function execution capabilities
- Extensible plugin system for custom model workflows
