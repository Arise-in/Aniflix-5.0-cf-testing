# Aniflix Sense — Your Anime Universe, Decoded

An AI-powered anime discovery companion. Find anime by mood, genre, or scene with intelligent recommendations.

## Tech Stack

- **Framework:** [React](https://reactjs.org/) + [Vite](https://vitejs.dev/)
- **Language:** [TypeScript](https://www.typescriptlang.org/)
- **Styling:** [Tailwind CSS](https://tailwindcss.com/)
- **UI Components:** [shadcn/ui](https://ui.shadcn.com/) (built with Radix UI and Tailwind)
- **Routing:** [React Router](https://reactrouter.com/)
- **State/Data Fetching:** [TanStack Query](https://tanstack.com/query/latest)
- **Backend/BaaS:** [Supabase](https://supabase.com/)
- **Icons:** [Lucide React](https://lucide.dev/)

## Getting Started

### Prerequisites

- Node.js (v22 recommended)
- Yarn (v1.22.22 recommended)

### Installation

1. Install dependencies:
   ```bash
   yarn install
   ```

2. Start the development server:
   ```bash
   yarn dev
   ```

3. Open your browser and navigate to the local URL provided by Vite (usually `http://localhost:5173`).

### Building for Production

To create a production build, run:
```bash
yarn build
```
The optimized build will be output to the `dist` directory.

### Testing

Run the test suite using Vitest:
```bash
yarn test
```

## Scripts

- `yarn dev`: Starts the Vite development server.
- `yarn build`: Builds the app for production.
- `yarn build:dev`: Builds the app for development.
- `yarn lint`: Runs ESLint to check for code quality issues.
- `yarn preview`: Previews the production build locally.
- `yarn test`: Runs the test suite using Vitest.
- `yarn test:watch`: Runs tests in watch mode.
