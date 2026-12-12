import React from 'react';
import { FlexWidget, TextWidget } from 'react-native-android-widget';

export function HereWidget({ items = [] }) {
  const topItems = items.filter((i) => !i.archived).slice(0, 3);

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
          text="Here!"
          style={{
            fontSize: 18,
            fontWeight: 'bold',
            color: '#141413',
          }}
        />
        <FlexWidget
          clickAction="OPEN_URI"
          clickActionData={{ uri: 'hereapp://add' }}
          style={{
            backgroundColor: '#2D5BFF',
            borderRadius: 12,
            paddingHorizontal: 12,
            paddingVertical: 5,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <TextWidget
            text="+ Добавить"
            style={{
              fontSize: 12,
              fontWeight: 'bold',
              color: '#FFFFFF',
            }}
          />
        </FlexWidget>
      </FlexWidget>

      {topItems.length === 0 ? (
        <FlexWidget
          style={{
            backgroundColor: '#FFFFFF',
            borderRadius: 14,
            padding: 12,
            width: 'match_parent',
          }}
        >
          <TextWidget
            text="Пока нет сохранённых заметок"
            style={{ fontSize: 12, color: '#686762' }}
          />
        </FlexWidget>
      ) : (
        <FlexWidget style={{ flexDirection: 'column', width: 'match_parent', gap: 6 }}>
          {topItems.map((item) => (
            <FlexWidget
              key={item.id}
              clickAction="OPEN_URI"
              clickActionData={{ uri: `hereapp://item/${item.id}` }}
              style={{
                backgroundColor: '#FFFFFF',
                borderRadius: 12,
                paddingHorizontal: 10,
                paddingVertical: 7,
                width: 'match_parent',
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <TextWidget
                text={item.title || item.url || 'Без названия'}
                maxLines={1}
                style={{
                  fontSize: 12.5,
                  fontWeight: '600',
                  color: item.read ? '#9C9A93' : '#141413',
                }}
              />
            </FlexWidget>
          ))}
        </FlexWidget>
      )}
    </FlexWidget>
  );
}
