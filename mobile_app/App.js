
import React from 'react';
import { WebView } from 'react-native-webview';

export default function App() {
  return (
    <WebView
      source={{
        uri: 'https://kisan-mitra-ai-xr4b.onrender.com/'
      }}
      style={{ flex: 1 }}
      javaScriptEnabled={true}
      domStorageEnabled={true}
      geolocationEnabled={true}
    />
  );
}
