import { useEffect, useState } from "react";
import type { GameRecord } from "../../../core/schema";
import type { CountryFeatureCollection } from "../../../types/geojson";
import { gameRepo } from "../../../storage/indexedDbRepos";
import { GameList } from "./GameList";
import { GameDetail } from "./GameDetail";

export function GamesTab(props: { geojson: CountryFeatureCollection }) {
  const [games, setGames] = useState<GameRecord[] | null>(null);
  const [selectedGame, setSelectedGame] = useState<GameRecord | null>(null);

  useEffect(() => {
    gameRepo.getAll().then((all) => {
      setGames(all.sort((a, b) => b.importedAtMs - a.importedAtMs));
    });
  }, []);

  if (selectedGame) {
    return (
      <GameDetail
        game={selectedGame}
        geojson={props.geojson}
        onBack={() => setSelectedGame(null)}
      />
    );
  }

  if (games === null) {
    return (
      <div style={{ padding: 16, color: "white", opacity: 0.75 }}>Loading games…</div>
    );
  }

  return <GameList games={games} onSelect={setSelectedGame} />;
}
