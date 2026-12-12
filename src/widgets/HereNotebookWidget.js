import React from 'react';
import { FlexWidget, TextWidget } from 'react-native-android-widget';

export function HereNotebookWidget({ notes = [] }) {
  const topNotes = [...notes]
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || (b.createdAt || 0) - (a.createdAt || 0))
    .slice(0, 3);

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
        <TextWidget
          text="Блокнот"
          style={{
            fontSize: 18,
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
            borderRadius: 14,
            padding: 12,
            width: 'match_parent',
          }}
        >
          <TextWidget
            text="Нажмите «+ Мысль», чтобы записать"
            style={{ fontSize: 12, color: '#686762' }}
          />
        </FlexWidget>
      ) : (
        <FlexWidget style={{ flexDirection: 'column', width: 'match_parent', gap: 6 }}>
          {topNotes.map((note) => {
            const preview = note.body || (note.todos && note.todos[0]?.text) || '';
            return (
              <FlexWidget
                key={note.id}
                clickAction="OPEN_URI"
                clickActionData={{ uri: `hereapp://notebook/note/${note.id}` }}
                style={{
                  backgroundColor: '#FFFFFF',
                  borderRadius: 12,
                  paddingHorizontal: 10,
                  paddingVertical: 7,
                  width: 'match_parent',
                  flexDirection: 'column',
                }}
              >
                <TextWidget
                  text={note.title || 'Без названия'}
                  maxLines={1}
                  style={{
                    fontSize: 12.5,
                    fontWeight: 'bold',
                    color: '#141413',
                  }}
                />
                {preview ? (
                  <TextWidget
                    text={preview}
                    maxLines={1}
                    style={{
                      fontSize: 11,
                      color: '#686762',
                    }}
                  />
                ) : null}
              </FlexWidget>
            );
          })}
        </FlexWidget>
      )}
    </FlexWidget>
  );
}
