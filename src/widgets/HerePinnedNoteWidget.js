import React from 'react';
import { FlexWidget, TextWidget } from 'react-native-android-widget';

function extractBlocks(note) {
  if (!note) return [];
  if (Array.isArray(note.blocks) && note.blocks.length > 0) return note.blocks;
  const out = [];
  if (note.body) {
    out.push({ id: 'txt-0', type: 'text', text: note.body });
  }
  (note.todos || []).forEach((t, idx) => {
    out.push({ id: t.id || `td-${idx}`, type: 'todo', text: t.text, checked: Boolean(t.checked) });
  });
  return out;
}

export function HerePinnedNoteWidget({ note = null }) {
  const blocks = extractBlocks(note).slice(0, 5);

  return (
    <FlexWidget
      style={{
        height: 'match_parent',
        width: 'match_parent',
        backgroundColor: '#F4F3EE',
        borderRadius: 22,
        padding: 14,
        flexDirection: 'column',
        justifyContent: 'space-between',
      }}
    >
      <FlexWidget
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          width: 'match_parent',
          marginBottom: 8,
        }}
      >
        <FlexWidget
          clickAction="OPEN_URI"
          clickActionData={{ uri: note ? `hereapp://notebook/note/${note.id}` : 'hereapp://notebook/pick-widget' }}
          style={{ flex: 1, marginRight: 8 }}
        >
          <TextWidget
            text={note ? note.title || 'Без названия' : 'Выберите блокнот'}
            maxLines={1}
            style={{
              fontSize: 16,
              fontWeight: 'bold',
              color: '#141413',
            }}
          />
        </FlexWidget>

        <FlexWidget
          clickAction="OPEN_URI"
          clickActionData={{ uri: 'hereapp://notebook/pick-widget' }}
          style={{
            backgroundColor: '#FFFFFF',
            borderRadius: 10,
            paddingHorizontal: 10,
            paddingVertical: 5,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <TextWidget
            text="Выбрать"
            style={{
              fontSize: 11,
              fontWeight: 'bold',
              color: '#2D5BFF',
            }}
          />
        </FlexWidget>
      </FlexWidget>

      {!note || blocks.length === 0 ? (
        <FlexWidget
          clickAction="OPEN_URI"
          clickActionData={{ uri: note ? `hereapp://notebook/note/${note.id}` : 'hereapp://notebook/pick-widget' }}
          style={{
            backgroundColor: '#FFFFFF',
            borderRadius: 14,
            padding: 12,
            width: 'match_parent',
          }}
        >
          <TextWidget
            text={note ? 'Заметка пока пуста — нажмите, чтобы дописать' : 'Нажмите «Выбрать», чтобы закрепить блокнот'}
            style={{ fontSize: 12, color: '#686762' }}
          />
        </FlexWidget>
      ) : (
        <FlexWidget style={{ flexDirection: 'column', width: 'match_parent', gap: 5 }}>
          {blocks.map((blk) =>
            blk.type === 'todo' ? (
              <FlexWidget
                key={blk.id}
                clickAction="TOGGLE_WIDGET_TODO"
                clickActionData={{ noteId: note.id, blockId: blk.id }}
                style={{
                  backgroundColor: '#FFFFFF',
                  borderRadius: 10,
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  width: 'match_parent',
                  flexDirection: 'row',
                  alignItems: 'center',
                }}
              >
                <TextWidget
                  text={blk.checked ? '☑' : '☐'}
                  style={{
                    fontSize: 14,
                    color: blk.checked ? '#2D5BFF' : '#686762',
                    marginRight: 8,
                  }}
                />
                <TextWidget
                  text={blk.text || ''}
                  maxLines={1}
                  style={{
                    fontSize: 12,
                    color: blk.checked ? '#9C9A93' : '#141413',
                  }}
                />
              </FlexWidget>
            ) : (
              <FlexWidget
                key={blk.id}
                clickAction="OPEN_URI"
                clickActionData={{ uri: `hereapp://notebook/note/${note.id}` }}
                style={{
                  backgroundColor: '#FFFFFF',
                  borderRadius: 10,
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  width: 'match_parent',
                }}
              >
                <TextWidget
                  text={blk.text || ''}
                  maxLines={2}
                  style={{ fontSize: 11.5, color: '#686762' }}
                />
              </FlexWidget>
            )
          )}
        </FlexWidget>
      )}
    </FlexWidget>
  );
}
