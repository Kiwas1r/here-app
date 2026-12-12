import React from 'react';
import { FlexWidget, SvgWidget, TextWidget } from 'react-native-android-widget';

const MIC_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/></svg>`;

const STOP_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="#FFFFFF"><rect x="6" y="6" width="12" height="12" rx="3"/></svg>`;

const WAVE_BARS = [10, 18, 26, 14, 24, 16, 22, 12];

export function HereVoiceWidget({ isRecording = false }) {
  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri: 'hereapp://widget-voice' }}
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
      {isRecording ? (
        <FlexWidget
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            flex: 1,
            marginRight: 12,
          }}
        >
          <FlexWidget
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              marginRight: 10,
            }}
          >
            {WAVE_BARS.map((h, idx) => (
              <FlexWidget
                key={idx}
                style={{
                  width: 4,
                  height: h,
                  borderRadius: 3,
                  backgroundColor: '#2D5BFF',
                  marginRight: 4,
                }}
              />
            ))}
          </FlexWidget>
          <TextWidget
            text="Слушаю…"
            style={{
              fontSize: 13,
              fontWeight: 'bold',
              color: '#141413',
            }}
          />
        </FlexWidget>
      ) : (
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
      )}

      <FlexWidget
        style={{
          width: 48,
          height: 48,
          borderRadius: 16,
          backgroundColor: isRecording ? '#E11D48' : '#2D5BFF',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <SvgWidget
          svg={isRecording ? STOP_SVG : MIC_SVG}
          style={{ width: 22, height: 22 }}
        />
      </FlexWidget>
    </FlexWidget>
  );
}
