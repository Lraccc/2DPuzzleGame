import GameCanvas from "@/components/GameCanvas";

export default function Home() {
  return (
    <main className="flex-1 w-full max-w-[1800px] mx-auto px-4 py-4 sm:py-6">
      <header className="mb-4">
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">
          Crossword Adventure
        </h1>
        <p className="text-sm text-muted mt-1">
          Every letter on the map starts buried under a gate. Walk into the gates to
          clear them and read what is written underneath.
        </p>
      </header>
      <GameCanvas />
    </main>
  );
}
