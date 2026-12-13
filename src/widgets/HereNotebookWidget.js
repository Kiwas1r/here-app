import React from 'react';
import { FlexWidget, TextWidget } from 'react-native-android-widget';

// Same 4x2 budget as HereWidget: one-line rows only, otherwise the second line pushes
// cards into each other on 120dp-tall widgets.
export function HereNotebookWidget({ notes = [] }) {
  const topNotes = [...notes]
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || (b.createdAt || 0) - (a.createdAt || 0))
    .slice(0, 2);

  const notePreview = (note) => {
    if (!note) return '';
    if (note.title) return note.title;
    if (note.body) return note.body;
    if (note.todos && note.todos[0]?.text) return note.todos[0].text;
    return 'Без названия';
  };

  return (
    <FlexWidget
      style={{
        height: 'match_parent',
        width: 'match_parent',
        backgroundColor: '#F4F3EE',
        borderRadius: 20,
        padding: 12,
        flexDirection: 'column',
        justifyContent: 'flex-start',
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
        <TextWidget
          text="Блокнот"
          style={{
            fontSize: 17,
            fontWeight: 'bold',
            color: '#141413',
          }}
        />
        <FlexWidget
          clickAction="OPEN_URI"
          clickActionData={{ uri: 'hereapp://notebook/quick' }}
          style={{
            backgroundColor: '#2D5BFF',
            borderRadius: 12,
            paddingHorizontal: 12,
            paddingVertical: 6,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <TextWidget
            text="+ Мысль"
            style={{
              fontSize: 12,
              fontWeight: 'bold',
              color: '#FFFFFF',
            }}
          />
        </FlexWidget>
      </FlexWidget>

      {topNotes.length === 0 ? (
        <FlexWidget
          clickAction="OPEN_URI"
          clickActionData={{ uri: 'hereapp://notebook/quick' }}
          style={{
            backgroundColor: '#FFFFFF',
            borderRadius: 12,
            paddingHorizontal: 10,
            paddingVertical: 8,
            width: 'match_parent',
          }}
        >
          <TextWidget
            text="Нажмите «+ Мысль», чтобы записать"
            maxLines={1}
            style={{ fontSize: 12, color: '#686762' }}
          />
        </FlexWidget>
      ) : (
        <FlexWidget style={{ flexDirection: 'column', width: 'match_parent', gap: 6 }}>
          {topNotes.map((note) => (
            <FlexWidget
              key={note.id}
              clickAction="OPEN_URI"
              clickActionData={{ uri: `hereapp://notebook/note/${note.id}` }}
              style={{
                backgroundColor: '#FFFFFF',
                borderRadius: 12,
                paddingHorizontal: 10,
                paddingVertical: 6,
                width: 'match_parent',
                flexDirection: 'row',
                alignItems: 'center',
              }}
            >
              <TextWidget
                text={notePreview(note)}
                maxLines={1}
                style={{
                  fontSize: 12,
                  fontWeight: '600',
                  color: '#141413',
                }}
              />
            </FlexWidget>
          ))}
        </FlexWidget>
      )}
    </FlexWidget>
  );
}
