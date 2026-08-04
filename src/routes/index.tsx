import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  component: Index,
});

function Index() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4">
      <section className="max-w-2xl text-center">
        <p className="text-sm font-medium uppercase tracking-[0.3em] text-muted-foreground">
          Listing Hub
        </p>
        <h1 className="mt-4 text-5xl font-semibold tracking-tight text-foreground sm:text-6xl">
          A fresh home for your listings.
        </h1>
        <p className="mt-4 text-base leading-7 text-muted-foreground sm:text-lg">
          Create, browse, and manage listings from one place.
        </p>
      </section>
    </main>
  );
}
