// app.json の設定に、開発中だけの変更を足す（Expo は app.json を読んだあと、このファイルの関数を呼ぶ）
module.exports = ({ config }) => {
  // 開発サーバーは分割したコードを eval で読み込むので、開発中だけ CSP に 'unsafe-eval' を足す。
  // 開発サーバー（npx expo start が NODE_ENV=development にする）のときだけ足し、ほかの組み立てには足さない
  if (process.env.NODE_ENV !== 'development') return config;
  const plugins = config.plugins.map((plugin) => {
    if (!Array.isArray(plugin) || plugin[0] !== 'expo-router') return plugin;
    const headers = { ...plugin[1].headers };
    headers['Content-Security-Policy'] = headers['Content-Security-Policy'].replace("script-src 'self'", "script-src 'self' 'unsafe-eval'");
    return [plugin[0], { ...plugin[1], headers }];
  });
  return { ...config, plugins };
};
