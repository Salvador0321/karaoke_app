import { homeScreenGuidePlatform } from '@/components/HomeScreenGuide';

const IPHONE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const IPAD_AS_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const ANDROID_CHROME = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const LINE_IPHONE = `${IPHONE_SAFARI} Line/14.20.0`;
const WINDOWS_CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

test('スマホのブラウザなら、端末に合わせた案内を出す', () => {
  expect(homeScreenGuidePlatform(IPHONE_SAFARI, 5, false)).toBe('ios');
  expect(homeScreenGuidePlatform(IPAD_AS_MAC, 5, false)).toBe('ios'); // iPad は Mac のふりをする
  expect(homeScreenGuidePlatform(ANDROID_CHROME, 5, false)).toBe('android');
  expect(homeScreenGuidePlatform(LINE_IPHONE, 5, false)).toBe('line');
});

test('PC・ホーム画面から開いているときは出さない', () => {
  expect(homeScreenGuidePlatform(WINDOWS_CHROME, 0, false)).toBeNull();
  expect(homeScreenGuidePlatform(IPAD_AS_MAC, 0, false)).toBeNull(); // タッチできない Mac
  expect(homeScreenGuidePlatform(IPHONE_SAFARI, 5, true)).toBeNull();
});
