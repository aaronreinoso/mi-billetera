# AGENTS.md

Guidance for AI coding agents working in `mi-billetera`.

## Project Overview

`mi-billetera` is a personal and household expense-tracking mobile/web app built with **Expo (SDK 54)**, **React Native (0.81)**, **React 19**, **TypeScript (strict mode)**, **React Navigation (Native Stack v7)**, and **Supabase** for authentication and persistence.

Core features:
- Shared household/couple expense tracking and balance calculation
- Loans tracker (`LoansScreen`, `loanService`)
- Household/group linking (`HouseholdScreen`, `groupService`)
- Budgets and recurring expenses (`budgetService`, `recurringService`)
- Offline queue support (`offlineQueueService`)
- Auth and password recovery via deep links (`mibilletera://`, `https://mibilletera.app`)

## Tech Stack

- **Runtime / Framework**: Expo `~54.0.31`, React Native `0.81.5`, React `19.1.0`, `newArchEnabled: true`
- **Language**: TypeScript `~5.9.2` (`strict: true` in `tsconfig.json`)
- **Navigation**: `@react-navigation/native` v7 + `@react-navigation/native-stack` v7
- **Backend**: `@supabase/supabase-js` v2
- **Local Storage**: `@react-native-async-storage/async-storage`, `expo-secure-store`
- **Build / Deploy**: EAS (`eas.json`, Android package `com.gya.mibilletera`)

## Repository Structure

```text
.
├── App.tsx                     # Root navigation, Supabase session listener, deep-link recovery
├── index.ts                    # Expo entry point
├── app.json                    # Expo config (scheme: mibilletera, EAS projectId)
├── eas.json                    # EAS build profiles
├── tsconfig.json               # TypeScript config (extends expo/tsconfig.base, strict: true)
├── .env.example                # Required EXPO_PUBLIC_SUPABASE_* variables
├── lib/
│   └── supabase.ts             # Supabase client initialization
├── src/
│   ├── components/
│   │   └── ui.tsx              # Shared UI primitives
│   ├── screens/
│   │   ├── LoginScreen.tsx
│   │   ├── HomeScreen.tsx
│   │   ├── AddExpenseScreen.tsx
│   │   ├── LoansScreen.tsx
│   │   ├── StatsScreen.tsx
│   │   └── HouseholdScreen.tsx
│   ├── services/               # Data access, Supabase queries, business flows
│   │   ├── authService.ts
│   │   ├── budgetService.ts
│   │   ├── expenseService.ts
│   │   ├── groupService.ts
│   │   ├── loanService.ts
│   │   ├── offlineQueueService.ts
│   │   └── recurringService.ts
│   ├── types/                  # Shared domain and navigation TypeScript types
│   │   ├── expense.ts
│   │   ├── navigation.ts
│   │   └── index.ts
│   └── utils/                  # Pure calculation & formatting helpers
│       ├── balance.ts
│       └── formatters.ts
└── tests/
    └── phase4_verify.test.ts   # Node assert unit verification for balance & formatters
```

## Setup & Commands

### Environment Variables

Copy `.env.example` to `.env` and fill in your Supabase credentials:

```bash
EXPO_PUBLIC_SUPABASE_URL=<your-supabase-url>
EXPO_PUBLIC_SUPABASE_ANON_KEY=<your-supabase-anon-key>
```

Never commit `.env` or hardcode real credentials in source files.

### Install & Run

```bash
npm install
npm start          # expo start
npm run android    # expo start --android
npm run ios        # expo start --ios
npm run web        # expo start --web
```

### Verification & Testing

Run TypeScript type-checking before finishing any code change:

```bash
npx tsc --noEmit
```

Unit tests in `tests/` use `node:assert` directly (no Jest/Vitest configured yet). Run them with Node (v22+ with TypeScript stripping) or `tsx` when modifying `src/utils/` or domain logic:

```bash
node --experimental-strip-types tests/phase4_verify.test.ts
```

## Architecture & Coding Conventions

1. **Strict TypeScript**: Keep `tsconfig.json` `strict: true` clean. Avoid `any`; export shared interfaces/types from `src/types/`.
2. **Separation of Concerns**:
   - **Screens (`src/screens/`)**: UI rendering, local view state, and navigation. Avoid embedding raw Supabase queries directly in screens.
   - **Services (`src/services/`)**: All Supabase calls, auth/recovery flows, and offline queue mutations.
   - **Utils (`src/utils/`)**: Pure, deterministic functions (balance math, date/currency/description encoding and formatting) that are easy to unit-test without React Native runtime dependencies.
   - **Components (`src/components/`)**: Reusable UI building blocks.
3. **UI Copy Language**: Existing user-facing UI strings, screen titles, and alerts are in **Spanish** (e.g., `Nuevo Gasto`, `Cargando aplicación`). Match Spanish for user-facing UI copy; keep code identifiers, comments, types, and commit messages in **English**.
4. **Navigation & Deep Links**: Keep `RootStackParamList` in `src/types/navigation.ts` in sync with `App.tsx` stack screens and `linking.config.screens`.
5. **Offline & Error Handling**: Preserve `offlineQueueService` behavior when modifying expense mutations. Guard async effects with mount flags (`isMounted`) as done in `App.tsx`.

## Git & Delivery Rules

- Use **Conventional Commits** (e.g., `feat(ui): ...`, `fix(loans): ...`, `chore: ...`).
- Never commit `.env`, secrets, or `node_modules/`.
- Keep changes scoped to the requested task; do not refactor unrelated screens or services unless asked.
- Verify `npx tsc --noEmit` passes after any TypeScript edit.
