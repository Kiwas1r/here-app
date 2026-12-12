import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { HereWidget } from './HereWidget';
import { HereNotebookWidget } from './HereNotebookWidget';
import { HerePinnedNoteWidget } from './HerePinnedNoteWidget';
import { HereVoiceWidget } from './HereVoiceWidget';

const ITEMS_KEY = '@here_app_items_v2';
const NOTEBOOK_KEY = '@here_app_notebook_v1';
const PINNED_WIDGET_NOTE_KEY = '@here_app_pinned_widget_note_v1';

function toggleBlockInNote(note, blockId) {
  if (Array.isArray(note.blocks) && note.blocks.length > 0) {
    const blocks = note.blocks.map((b) =>
      b.id === blockId && b.type === 'todo' ? { ...b, checked: !b.checked } : b
    );
    const todos = blocks
      .filter((b) => b.type === 'todo')
      .map((b) => ({ id: b.id, text: b.text, checked: Boolean(b.checked) }));
    return { ...note, blocks, todos };
  }
  const todos = (note.todos || []).map((t) =>
    t.id === blockId ? { ...t, checked: !t.checked } : t
  );
  return { ...note, todos };
}

export async function widgetTaskHandler(props) {
  const widgetName = props.widgetInfo?.widgetName;

  if (props.clickAction === 'TOGGLE_WIDGET_TODO') {
    const { noteId, blockId } = props.clickActionData || {};
    if (noteId && blockId) {
      try {
        const raw = await AsyncStorage.getItem(NOTEBOOK_KEY);
        const notes = raw ? JSON.parse(raw) : [];
        const updated = notes.map((n) => (n.id === noteId ? toggleBlockInNote(n, blockId) : n));
        await AsyncStorage.setItem(NOTEBOOK_KEY, JSON.stringify(updated));
        const pinnedId = (await AsyncStorage.getItem(PINNED_WIDGET_NOTE_KEY)) || noteId;
        const target = updated.find((n) => n.id === pinnedId) || updated[0] || null;
        props.renderWidget(<HerePinnedNoteWidget note={target} />);
      } catch {}
    }
    return;
  }

  if (widgetName === 'HereVoiceWidget') {
    props.renderWidget(<HereVoiceWidget />);
    return;
  }

  if (widgetName === 'HerePinnedNoteWidget') {
    let notes = [];
    let pinnedId = null;
    try {
      const [rawNotes, rawPinned] = await Promise.all([
        AsyncStorage.getItem(NOTEBOOK_KEY),
        AsyncStorage.getItem(PINNED_WIDGET_NOTE_KEY),
      ]);
      notes = rawNotes ? JSON.parse(rawNotes) : [];
      pinnedId = rawPinned || null;
    } catch {
      notes = [];
    }
    const target = (pinnedId && notes.find((n) => n.id === pinnedId)) || notes[0] || null;
    props.renderWidget(<HerePinnedNoteWidget note={target} />);
    return;
  }

  if (widgetName === 'HereNotebookWidget') {
    let notes = [];
    try {
      const raw = await AsyncStorage.getItem(NOTEBOOK_KEY);
      if (raw) notes = JSON.parse(raw);
    } catch {
      notes = [];
    }
    props.renderWidget(<HereNotebookWidget notes={notes} />);
    return;
  }

  if (widgetName === 'HereWidget') {
    let items = [];
    try {
      const raw = await AsyncStorage.getItem(ITEMS_KEY);
      if (raw) items = JSON.parse(raw);
    } catch {
      items = [];
    }
    props.renderWidget(<HereWidget items={items} />);
  }
}
