import { useEffect, useState } from "react";
import type { Note } from "@vtt/shared";
import { api } from "./api";
import { NoteModal } from "./playerNotes";
import { Button, ErrorText, MoreMenu, Panel, useConfirm } from "./ui";

/** Notas privadas do mestre, em Markdown, com autosave. */
export function NotesPanel() {
  const confirm = useConfirm();
  const [notes, setNotes] = useState<Note[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [error, setError] = useState<string>();

  useEffect(() => {
    void api.notes().then(setNotes, () => setError("Não consegui carregar as notas"));
  }, []);

  async function create() {
    setError(undefined);
    try {
      const note = await api.createNote({ title: "Nova nota" });
      setNotes((list) => [note, ...list]);
      setSelectedId(note.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Algo deu errado");
    }
  }

  async function remove(note: Note) {
    const ok = await confirm({
      title: `Apagar "${note.title}"?`,
      message: "A nota some para sempre.",
      confirmLabel: "Apagar",
      danger: true,
    });
    if (!ok) return;
    try {
      await api.deleteNote(note.id);
      setNotes((list) => list.filter((n) => n.id !== note.id));
      if (selectedId === note.id) setSelectedId(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Algo deu errado");
    }
  }

  const selected = notes.find((n) => n.id === selectedId);
  return (
    <Panel title="Notas do mestre" gm count={notes.length}>
      <p className="details">Só você vê. Cada nota abre numa janela grande, com barra de texto.</p>
      <div className="actions">
        <Button icon="plus" onClick={() => void create()}>
          Nova nota
        </Button>
      </div>
      <ul className="list">
        {notes.map((note) => (
          <li key={note.id} className={`row ${selectedId === note.id ? "selected" : ""}`}>
            <span className="row-name">
              <button type="button" onClick={() => setSelectedId(note.id)}>
                {note.title}
              </button>
            </span>
            <MoreMenu
              label={`Mais ações de ${note.title}`}
              items={[
                { label: "Apagar", icon: "trash", danger: true, onSelect: () => void remove(note) },
              ]}
            />
          </li>
        ))}
      </ul>
      {notes.length === 0 && <p className="details">Nenhuma nota ainda.</p>}
      {selected && (
        <NoteModal
          key={selected.id}
          gm
          note={selected}
          onSaved={(saved) => setNotes((list) => list.map((n) => (n.id === saved.id ? saved : n)))}
          onClose={() => setSelectedId(null)}
        />
      )}
      <ErrorText>{error}</ErrorText>
    </Panel>
  );
}
