This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Mathematics workspace

The Mathematics workspace at `/mathematics` uses the authenticated Notebook API.
Its top-level `Mathematics` folder contains user-created subjects, which may
contain nested topics. Mathematics notes remain ordinary Notebook notes and
store their structured content in the existing `content` field as JSON:

- `format`: `after-hours-mathematics`
- `version`: `1`
- `kind`: the note type, such as `formula`, `practice`, or `derivation`
- `searchMarker`: a versioned marker used by the existing Notebook search API
- `sections`: typed text fields for definitions, theorems, derivations,
  examples, questions, solutions, explanations, mistakes, and corrections
- `equations`: LaTeX strings with an inline or display setting

Unrecognized or legacy plain-text note content remains readable as an
explanation. Equations are rendered with KaTeX and are not interpreted as
arbitrary HTML.
