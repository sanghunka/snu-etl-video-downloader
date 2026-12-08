# 개발 안내

## 명령

```bash
npm install
npm test
npm run zip
```

- `npm test`는 `fixtures/`에 저장된 플레이어 페이지로 강의 영상 감지를 검사합니다. 예전 플레이어와 video.js v8 플레이어를 모두 확인합니다.
- `npm run zip`은 크롬 웹스토어에 올릴 압축 파일을 `dist/`에 만듭니다. 확장 프로그램에 필요한 파일만 담으며, 담을 목록은 `scripts/zip.js`에 있습니다.

## 로컬에서 확인

`chrome://extensions`에서 개발자 모드를 켜고 "압축해제된 확장 프로그램을 로드합니다"로 이 폴더를 불러옵니다. 수정할 때마다 그 페이지에서 새로고침을 누르고, 이미 열려 있던 eTL 탭도 새로고침합니다.

## 구조

- `detect.js`: 강의 영상 감지와 인식 실패 판정. content script, background, 테스트가 함께 씁니다. 영상 서버 호스트는 이 파일에만 있습니다.
- `content.js`: 플레이어 프레임에서 감지를 실행하고 알림을 띄웁니다.
- `background.js`: 아이콘 상태, 다운로드, 익명 이벤트 전송. 탭별 상태를 메모리에 두지 않고 필요할 때 content script에 묻습니다.
- `popup.*`: 안내 문구와 인식 실패 진단 정보.

## 릴리스

1. `manifest.json`의 버전을 올리고 `CHANGELOG.md`에 항목을 추가합니다.
2. 수집 항목이나 권한이 바뀌면 `PRIVACY.md`와 `store/`의 설명을 함께 고칩니다.
3. `npm test`를 통과시킨 뒤 `npm run zip`으로 만든 파일을 웹스토어에 올립니다.
