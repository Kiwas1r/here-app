import React from 'react';
import { FlexWidget, TextWidget } from 'react-native-android-widget';

export function HereVoiceWidget() {
  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri: 'hereapp://notebook/voice' }}
      style={{
        height: 'match_parent',
        width: 'match_parent',
        backgroundColor: '#F4F3EE',
        borderRadius: 22,
        padding: 14,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
      }}
    >
      <FlexWidget style={{ flexDirection: 'column', flex: 1, marginRight: 10 }}>
        <TextWidget
          text="Диктофон"
          style={{
            fontSize: 16,
            fontWeight: 'bold',
            color: '#141413',
          }}
        />
        <TextWidget
          text="Нажмите и диктуйте мысль в Блокнот"
          maxLines={2}
          style={{
            fontSize: 11.5,
            color: '#686762',
            marginTop: 2,
          }}
        />
      </FlexWidget>

      <FlexWidget
        style={{
          width: 48,
          height: 48,
          borderRadius: 16,
          backgroundColor: '#2D5BFF',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <TextWidget
          text="🎙"
          style={{
            fontSize: 20,
            color: '#FFFFFF',
          }}
        />
      </FlexWidget>
    </FlexWidget>
  );
}
