# AI Slop Courtroom

**Innocent until proven generated.** AI Slop Courtroom is a hackathon project that puts questionable code, design, and writing on trial. An AI judge hands down a verdict, a roast, and, if you’re found guilty, an absurd sentence and a fictional fine. It’s satire, not a code audit.

## How it works

1. **Enter the evidence.** Sign in with GitHub at the [courtroom](apps/web/app/page.tsx). Paste code or text, link to a public repo, file, or webpage, or upload a screenshot for a design case. For code cases, you can also pick from your public GitHub repos. The judge reviews submitted evidence, not an entire repository.
2. **Face the judge.** The [`judge` Supabase Edge Function](supabase/functions/judge/index.ts) sends the evidence to OpenRouter and validates the model’s structured verdict against the category’s [charge list](supabase/functions/_shared/charges.ts). It can cite a similar case as precedent for a returning defendant.
3. **Watch the verdict.** The [courtroom UI](apps/web/components/courtroom.tsx) stages an “All rise” moment before revealing the charges, sentence, and fine. The public Hall of Shame updates via Supabase Realtime and ranks cases by fine. The [database migration](supabase/migrations/20261210111000_create_courtroom_schema.sql) keeps public `cases` separate from private `judge_notes`.

Anyone can browse the Hall of Shame. Don’t submit secrets or private material: evidence is sent to OpenRouter, and case records are public.

**Stack:** Next.js 16, React 19, TypeScript, Tailwind CSS, shadcn/ui, Turborepo, Supabase (Auth, Postgres, Realtime, and Edge Functions), and OpenRouter.

## Run locally

Use Node.js 20.9+ and npm. You’ll need a Supabase project with the database and function deployed as described below. Create `apps/web/.env.local` with your project URL and publishable key:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
```

From the repo root:

```bash
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Set up Supabase

1. Enable the [GitHub Auth provider](https://supabase.com/docs/guides/auth/social-login/auth-github) in your Supabase project. Use the callback URL shown by Supabase in the GitHub OAuth app settings, then add `http://localhost:3000/auth/callback` to Supabase Auth’s allowed redirect URLs. For a hosted frontend, also allow its `/auth/callback` URL.
2. With the [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started) installed, run these commands from the repo root. Run `supabase init` first if `supabase/config.toml` doesn’t exist.

```bash
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase db push
supabase secrets set OPENROUTER_API_KEY="$OPENROUTER_API_KEY"
supabase functions deploy judge
```

Set `OPENROUTER_API_KEY` in your shell before running the secrets command. Hosted Supabase supplies `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to the function; never put the service-role key or OpenRouter key in the frontend. The optional `OPENROUTER_MODEL` function secret overrides the default; choose a model that supports tool calls and image input to handle all three categories.
