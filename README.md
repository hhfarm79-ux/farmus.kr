# 팜어스 주식회사

www.farmus.kr 을 위한 정적 사이트입니다. 한국어가 기본 언어이고, 재배 관리 → 가공·품질 → 패키지·브랜딩 → 판매·유통 순서로 회사를 소개합니다.

이전 그누보드(farmus.kr)의 글, 브랜드 자료, 상표등록증, ORGANIC STORY 24편, Farm & Farmers, FARMUS TV 영상을 옮겨 두었습니다. 디자인·패키지 작업은 농업매니지먼트 안의 개발 사례입니다.

## 이 저장소로 함께 작업하는 방법

- 이 저장소(`hhfarm79-ux/farmus.kr`)가 사이트의 원본입니다. 이전처럼 zip 파일을 주고받지 않고, 수정은 모두 여기에 기록됩니다.
- 고칠 내용은 Claude 프로젝트 「팜어스 사이트 관리」에 말로 요청하면 됩니다. Claude가 작업용 브랜치에서 고친 뒤 Pull Request(PR)를 열고, 확인 후 병합(Merge)하면 `main` 에 반영됩니다.
- 글·사진·회사 정보는 주로 `src/data/*.json`, 페이지는 `src/pages/`, 이미지는 `public/media/` 에 있습니다.
- 비밀번호·토큰(`.env`, `.dev.vars`)은 절대 저장소에 올리지 않습니다. 이 저장소는 공개(public)입니다.

## 로컬에서 보기

Node.js 22 이상이 필요합니다.

```bash
npm install
npm run dev
```

브라우저에서 http://127.0.0.1:43123 을 엽니다.

```bash
npm run build
npm run preview
```

`dist/` 가 배포 산출물입니다. 페이지는 모두 미리 렌더링된 HTML입니다.

문의는 전화 `070. 8150. 1117` 만 받습니다. 문의 폼과 AI 안내는 없습니다.

소통 페이지의 「팜어스 SNS」 코너에는 유튜브·인스타그램·페이스북·네이버 카페로 가는 큰 아이콘이 있습니다. (인스타그램 사진 API는 지금 화면에 쓰지 않습니다.) 토큰을 만드는 방법과 60일마다 자동으로 갱신하는 방법은 아래 「인스타그램 사진」을 따릅니다.

## 인스타그램 사진

쓰는 값의 이름은 `INSTAGRAM_ACCESS_TOKEN` 입니다. 코드에는 넣지 않습니다. 호스팅의 환경 변수와 GitHub Actions 비밀에만 넣습니다.

### 1. 프로페셔널 계정으로 바꾸기

1. 인스타그램 앱에서 @farmuskr 로 로그인합니다.
2. 프로필 → 설정 → **계정 유형 및 도구** → **프로페셔널 계정으로 전환**을 누릅니다.
3. **비즈니스** 또는 **크리에이터**를 고릅니다. 개인 계정은 사진 API를 쓰지 못합니다.

### 2. 페이스북 페이지 연결

1. 같은 설정의 **페이지에 연결** 또는 Meta 비즈니스 설정에서 페이스북 페이지를 연결합니다.
2. 페이지는 [facebook.com/us.farm.1](https://www.facebook.com/us.farm.1) 입니다.
3. 페이지 관리자인 페이스북 계정으로 연결해야 합니다.

### 3. Meta 개발자 앱 만들기

1. [developers.facebook.com](https://developers.facebook.com/) 에 그 페이스북 계정으로 로그인합니다.
2. **내 앱 → 앱 만들기**를 누릅니다.
3. 사용 사례에서 **Instagram** 을 고르고, 앱 이름은 Farmus 처럼 알아보기 쉬운 이름으로 둡니다.
4. 앱 대시보드에서 **Instagram → API setup with Instagram login** 을 엽니다.
5. @farmuskr 를 테스터로 추가한 뒤, 인스타그램에서 테스터 초대를 수락합니다.
6. 같은 화면의 **Generate token** 으로 짧은 수명의 토큰을 만듭니다. 이 토큰은 한 시간 정도만 유효합니다.

### 4. 60일짜리 장기 토큰으로 바꾸기

앱 비밀은 이 한 번만 쓰고, 사이트나 깃에는 넣지 않습니다. 자기 컴퓨터 터미널에서만 실행합니다.

```bash
curl -s "https://graph.instagram.com/access_token?grant_type=ig_exchange_token&client_secret=앱시크릿&access_token=짧은토큰"
```

응답의 `access_token` 이 약 60일짜리 장기 토큰입니다. `expires_in` 은 초 단위입니다.

확인:

```bash
curl -s "https://graph.instagram.com/me/media?fields=id,permalink&limit=1&access_token=장기토큰"
```

사진 목록이 오면 성공입니다.

### 5. 토큰을 넣는 곳

사이트는 실행 중에 이 값을 읽습니다. 다시 빌드하지 않아도 다음 요청부터 사진이 나옵니다.

**Cloudflare Pages**

1. 프로젝트 → **Settings → Environment variables**.
2. 이름 `INSTAGRAM_ACCESS_TOKEN`, 값에 장기 토큰. Production 과 Preview 둘 다.
3. 저장 후 함수가 다시 배포되게 한 번 재배포합니다.

자동 갱신분을 받으려면 KV도 만듭니다.

1. Cloudflare → **Workers & Pages → KV → Create**.
2. Pages 프로젝트 → **Settings → Functions → KV namespace bindings**.
3. Variable name 은 `INSTAGRAM_KV`, 방금 만든 네임스페이스를 고릅니다.

**Vercel**

1. 프로젝트 → **Settings → Environment Variables**.
2. 이름 `INSTAGRAM_ACCESS_TOKEN`, 값에 장기 토큰. Production 과 Preview.
3. 저장 후 한 번 재배포합니다.

토큰이 없으면 `/api/instagram` 은 사진을 주지 않고, 페이지는 링크 카드만 보여 줍니다.

### 6. 만료 전에 자동으로 갱신하기

장기 토큰은 약 60일 뒤 만료됩니다. 만료 전에 같은 주소로 갱신하면 다시 60일이 붙고, 비용은 없습니다. 갱신에는 앱 비밀이 필요 없습니다.

저장소의 GitHub Actions 가 매주 월요일 03:00 UTC 에 `scripts/refresh-instagram-token.mjs` 를 실행합니다. 단, 비밀을 넣기 전에는 실패 메일이 오지 않도록 자동 실행을 꺼 두었습니다. 아래 비밀을 모두 넣은 뒤 `.github/workflows/refresh-instagram-token.yml` 의 `schedule` 두 줄 앞 `#` 을 지우면 켜집니다. Actions 탭에서 **Refresh Instagram token → Run workflow** 로 바로 돌릴 수도 있습니다.

GitHub 저장소 → **Settings → Secrets and variables → Actions** 에 넣습니다.

| 비밀 이름 | 필수 | 하는 일 |
| --- | --- | --- |
| `INSTAGRAM_ACCESS_TOKEN` | 예 | 지금 쓰는 장기 토큰. 다음 실행이 이 값을 갱신합니다. |
| `GH_PAT` | 예 | 갱신된 토큰을 다시 이 비밀에 저장합니다. fine-grained PAT, 이 저장소의 Secrets 쓰기 권한. |
| `CLOUDFLARE_API_TOKEN` | Pages를 쓸 때 | KV에 새 토큰을 씁니다. 권한은 Workers KV Storage Edit. |
| `CLOUDFLARE_ACCOUNT_ID` | Pages를 쓸 때 | 계정 ID. |
| `CLOUDFLARE_KV_NAMESPACE_ID` | Pages를 쓸 때 | 위에서 만든 KV 네임스페이스 ID. |
| `VERCEL_TOKEN` | Vercel을 쓸 때 | 계정 토큰. |
| `VERCEL_PROJECT_ID` | Vercel을 쓸 때 | 프로젝트 ID. |
| `VERCEL_TEAM_ID` | 팀 프로젝트일 때 | 팀 ID. 개인 프로젝트면 비웁니다. |

사이트 함수는 KV에 값이 있으면 그 토큰을, 없으면 `INSTAGRAM_ACCESS_TOKEN` 환경 변수를 사용합니다. 그래서 첫 토큰은 환경 변수에 두고, 갱신 이후에는 KV 또는 Vercel 환경 변수가 새 값으로 바뀝니다. 로그에는 토큰을 출력하지 않습니다.

## ✏️ 화면 편집 (/edit)

주소: https://www.farmus.kr/edit/ — 관리자 비밀번호(`/admin` 과 같은 것)로 로그인합니다. 로그인은 12시간 유지됩니다.

1. 실제 홈페이지와 똑같은 화면이 나옵니다. 위쪽 메뉴로 모든 페이지를 오갈 수 있습니다.
2. 점선이 보이는 **글을 눌러 바로 고칩니다.** 줄바꿈은 Enter, 굵게는 Ctrl+B(Mac은 ⌘+B).
3. 칸을 누르면 파란 테두리와 손잡이가 생기고, 아래쪽 **도구 막대**로 꾸밉니다 (MS 오피스처럼).
   - **글씨체·크기·굵게·기울임·밑줄·글자 색·배경 색·자간·줄 간격**: 글자를 끌어서 고르면 그 글자에만, 안 고르면 칸 전체에 적용됩니다.
   - **정렬**: 왼쪽·가운데·오른쪽·양쪽.
   - **칸 크기**: 오른쪽 손잡이(너비), 아래 손잡이(높이), 모서리 손잡이(둘 다, 사진은 비율 유지).
   - **칸 위치**: 칸◀ / 칸■ / 칸▶ 로 줄 안에서 왼쪽·가운데·오른쪽에 두고, 왼쪽 위 **✥** 를 끌면 원하는 곳으로 옮깁니다. [↺ 크기·위치]로 되돌립니다.
   - 휴대폰 화면(640px 이하)에서는 ✥ 로 옮긴 위치와 글 옆에 띄운 사진을 풀어, 화면 밖으로 나가지 않게 합니다.
4. **칸 넣기·지우기**: 칸을 고른 뒤 [＋ 글] [＋ 제목] [＋ 사진] 을 누르면 그 아래에 새 칸이 생깁니다. 새로 넣은 칸은 [🗑 지우기], 원래 있던 칸은 [🙈 숨기기](다시 보이게 할 수 있음).
5. **사진**: 사진을 누르면 고르고, 두 번 누르거나 [🖼 바꾸기]로 새 사진(JPG·PNG·WEBP)을 고릅니다. 큰 사진은 자동으로 줄여서 올립니다. 사진을 글 옆에 띄우거나(사진◀글, 글▶사진), 모서리를 둥글게 할 수 있습니다. 고른 사진은 Delete 키로도 지웁니다/숨깁니다.
6. 오른쪽 아래 **[저장]** 을 누르면 사이트에 **바로** 반영됩니다(다시 빌드하지 않음).
   - **[모두 취소]**: 아직 저장하지 않은 수정을 모두 취소
   - **[이 칸 원래대로]**: 그 칸의 글·사진·꾸밈을 처음대로 (칸을 누른 뒤 → [저장])
   - **[📝 게시판]**: 이야기·공지·브랜드 게시판 글은 `/admin` 에서 씁니다.
7. 머리말·꼬리말(회사 주소, 메뉴 아래 글 등)을 고치거나 꾸미면 모든 페이지에 똑같이 바뀝니다. 새로 넣은 칸은 그 페이지에만 생깁니다.

### 📊 방문 통계 (/edit/stats)

편집 화면 도구 막대의 **[📊 방문 통계]** 또는 https://www.farmus.kr/edit/stats 에서 봅니다. 오늘·어제 방문자, 기간별(7일·30일·90일·1년) 방문자와 조회수, 많이 본 페이지, 들어온 경로, 기기, 접속 국가, 최근 방문 50건이 나옵니다.

- 방문자는 하루에 한 사람을 1명으로 셉니다. 검색 로봇, 관리자로 로그인한 브라우저, 미리보기 주소(`*.workers.dev`)는 세지 않습니다.
- 쿠키를 쓰지 않고 IP 주소도 저장하지 않습니다. 접속 국가는 Cloudflare가 알려 주는 나라 코드만 남깁니다(2026-12-30 이후 배포부터). 기록은 D1 `visits` 표(`migrations/0006_visits.sql`, 없으면 첫 방문 때 자동으로 만듦)에 400일 동안 둡니다. 코드는 `server/visits.mjs`, 화면은 `public/edit-kit/stats.js`.

### 개발자용
- 빌드 마지막에 `scripts/mark-editable.mjs` 가 `dist/` 의 글 칸(h1–h6, p, li, td 등)과 사진에 `data-e` 열쇠를 붙입니다. 열쇠는 원래 글로 만들기 때문에, 코드에서 그 글을 바꾸면 화면 편집으로 고친 내용은 더 이상 붙지 않고 코드의 글이 나옵니다.
- 고친 내용은 D1 `page_edits` 표(`migrations/0003_page_edits.sql`)에 저장되고, `worker/index.js` 가 페이지를 보낼 때 HTMLRewriter로 덮어씁니다. 표가 아직 없으면 원래 페이지를 그대로 보냅니다.
- 같은 표에 칸 꾸밈(`s:<열쇠>`, kind `style`, 값은 정해진 항목만 담은 JSON)과 새로 넣은 칸(`n<12자리>`, kind `new`, 값은 `{after, tag, html|src, style}`)도 저장합니다. 새 칸은 `after` 칸 바로 뒤에 붙고, 새 칸끼리는 이어 붙습니다. 꾸밈 항목과 CSS 변환은 `server/edit-style.mjs` 한 곳에 있고, 편집 화면도 같은 함수를 받아 씁니다. 데이터베이스 구조 변경(마이그레이션)은 없습니다.
- 사진은 기존 `/api/admin/media`(D1 `media` 표)에 저장됩니다. 저장 API는 `POST /api/admin/edits`, 편집 도구는 `public/edit-kit/`.
- 새 비밀은 필요 없습니다. 기존 `ADMIN_PASSWORD`, `SESSION_SECRET` 을 씁니다.

## Cloudflare (Workers)

지금은 Cloudflare **Workers** 프로젝트 `farmus-kr` 로 배포합니다. 2026-12-30부터 GitHub 자동 배포를 끊고 노트북에서 바로 올립니다(`노트북에서_바로_고치기.md`). `main` 에 병합해도 사이트는 바뀌지 않습니다. 정적 페이지는 `dist/`, 게시판 API와 글 페이지는 `worker/index.js` 가 D1 데이터베이스 `farmus` 와 함께 처리합니다. 관리자 비밀번호는 Worker의 **설정 → 변수 및 비밀** 에 `ADMIN_PASSWORD`, `SESSION_SECRET` 를 "비밀(Secret)"로 넣습니다.

아래는 예전 Pages 방식 안내입니다.

## Cloudflare Pages (예전 방식)

1. Cloudflare에 로그인하고 **Workers & Pages → Create → Pages → Connect to Git** 을 선택합니다.
2. 이 저장소를 연결합니다.
3. 빌드 설정
   - Framework preset: **None** (또는 Astro)
   - Build command: `npm run build`
   - Build output directory: `dist`
4. 인스타그램 사진을 붙이려면 **Settings → Environment variables** 에 `INSTAGRAM_ACCESS_TOKEN` 을 넣습니다. 만드는 법은 위의 「인스타그램 사진」을 따릅니다. 문의 폼이나 AI 키는 없습니다.
5. **Custom domains → Set up a custom domain** 에 `www.farmus.kr` 을 추가합니다. 안내되는 대상 호스트(보통 `<프로젝트>.pages.dev`)를 아래 DNS에 넣습니다.
6. 인증서가 발급되면 주소 창에 자물쇠가 생깁니다. 별도 인증서 구매는 필요 없습니다.

## Vercel

1. [Vercel](https://vercel.com)에서 이 저장소를 Import 합니다.
2. Framework Preset이 Astro로 잡혀도 됩니다. 빌드가 서버 어댑터를 요구하면 Framework를 **Other** 로 두고
   - Build command: `npm run build`
   - Output directory: `dist`
3. **Settings → Domains** 에 `www.farmus.kr` 을 추가합니다. Vercel이 보여주는 CNAME 대상은 보통 `cname.vercel-dns.com` 입니다.
4. HTTPS 인증서는 도메인 확인이 끝나면 Vercel이 발급합니다. `api/instagram` 만 서버리스 함수로 올라갑니다. 토큰은 Environment Variables 의 `INSTAGRAM_ACCESS_TOKEN` 입니다.

## hosting.kr 에서 www.farmus.kr 연결

DNS는 hosting.kr에 둡니다. 네임서버를 Cloudflare나 Vercel로 옮기지 않아도 됩니다.

1. hosting.kr에 로그인합니다.
2. **나의 서비스 / 도메인 관리**에서 `farmus.kr` 을 고릅니다.
3. **DNS 레코드 관리**를 엽니다. 기존 `www` 레코드가 있으면 값을 바꾼 뒤 저장합니다.
4. 레코드를 추가합니다.

| 호스팅 | 타입 | 호스트 | 값 | TTL |
| --- | --- | --- | --- | --- |
| Cloudflare Pages | CNAME | `www` | `<프로젝트>.pages.dev` | 300–3600 |
| Vercel | CNAME | `www` | `cname.vercel-dns.com` | 300–3600 |

호스트 칸에는 `www` 만 넣습니다. `www.farmus.kr` 전체를 넣으면 이름이 두 번 붙을 수 있습니다. 값 끝의 점은 패널이 요구할 때만 붙입니다.

5. 루트 `farmus.kr` (www 없음)은 CNAME을 둘 수 없는 패널이 많습니다. hosting.kr의 **도메인 포워딩**으로 `https://www.farmus.kr` 로 보냅니다.
6. 전파에 몇 분에서 몇 시간이 걸릴 수 있습니다. 호스팅 쪽 도메인 상태가 Active / Valid가 되면 HTTPS가 붙습니다.
7. 기존 그누보드를 내리기 전에는 `www` 만 새 사이트로 연결해 내용을 확인하는 편이 안전합니다.

## 빌드 중 유튜브

`npm run build` 는 `https://www.youtube.com/@farmuskr` 채널(`UCR1hyY0qsjYuBlv8gH3cf6w`)의 공개 RSS를 읽어 `src/data/youtube.json` 을 갱신합니다. 네트워크가 막히면 저장소에 들어 있는 목록을 그대로 씁니다.

## 소유자가 이어서 할 일

- Cloudflare Pages 또는 Vercel 계정을 만들고 이 저장소를 연결합니다.
- hosting.kr DNS에 `www` CNAME을 넣고, 루트 도메인은 www로 포워딩합니다.
- 협업 문의는 소통 페이지와 하단의 전화 `070. 8150. 1117` 입니다.
- 인스타그램 최근 사진은 위의 「인스타그램 사진」대로 토큰을 넣으면 붙습니다. 토큰이 없으면 링크만 보입니다.
- 회사소개와 하단 회사정보에는 대표자 윤상현, 사업자등록번호 418-81-28931이 표시됩니다. 맨 아래 줄은 「© All Copyright Reserved by farmus 로고」를 가운데 정렬로 보여 줍니다.
- 유튜브 목록은 다시 빌드할 때 갱신됩니다. 최근 영상은 세로 숏츠 격자로 보여 줍니다.

## Cloudflare 무료 플랜에 올리기

카드 등록 없이 Cloudflare Pages와 D1만 사용합니다. R2는 쓰지 않습니다. 글에 올리는 사진은 브라우저에서 줄인 뒤 D1에 저장합니다. 예전 Cafe24 사이트는 끄지 않고, hosting.kr에서 `www` CNAME만 바꾸면 새 사이트로 전환됩니다. 되돌릴 때는 CNAME을 다시 Cafe24로 돌리면 됩니다.

1. [dash.cloudflare.com](https://dash.cloudflare.com) 에 로그인합니다. 결제 수단을 요구하면 Workers Paid가 아니라 **Free** 플랜을 고릅니다.
2. **Workers & Pages → Create → Pages → Connect to Git** 으로 이 저장소를 연결합니다.
3. 빌드 설정
   - Build command: `npm run build`
   - Build output directory: `dist`
4. **Workers & Pages → D1 → Create** 로 데이터베이스 이름을 `farmus` 로 만듭니다. 생긴 `database_id` 를 저장소의 `wrangler.toml` 에 있는 `database_id` 자리에 넣습니다.
5. Pages 프로젝트 → **Settings → Functions → D1 database bindings**. Variable name 은 `DB`, 데이터베이스는 `farmus`.
6. 같은 프로젝트의 **Settings → Environment variables** 에 비밀을 넣습니다. 값은 코드에 적지 않습니다.
   - `ADMIN_PASSWORD`: 관리자 비밀번호. 또는 `ADMIN_PASSWORD_HASH` 에 `pbkdf2:반복횟수:솔트16진수:해시16진수` 형식. 둘 중 해시가 있으면 해시만 확인합니다.
   - `SESSION_SECRET`: 로그인 쿠키를 서명하는 긴 임의의 문자열.
   - 인스타그램을 쓰면 `INSTAGRAM_ACCESS_TOKEN`.
   Production과 Preview 둘 다 넣습니다.
7. 컴퓨터에서 로그인한 뒤 스키마와 기존 글을 올립니다.

```bash
npx wrangler login
npx wrangler d1 migrations apply farmus --remote
```

`migrations/0001_schema.sql` 이 표를 만들고 `migrations/0002_seed.sql` 이 기존 ORGANIC STORY, 공지, 브랜드 글을 넣습니다.

8. Pages에서 배포가 끝나면 **Custom domains** 에 `www.farmus.kr` 을 추가합니다. 안내되는 대상은 보통 `<프로젝트>.pages.dev` 입니다.
9. hosting.kr → `farmus.kr` → **DNS 레코드** 에서 `www` CNAME 값만 그 대상으로 바꿉니다. Cafe24 원본 레코드는 메모해 두고, 문제 생기면 그 값으로 되돌립니다. 루트 `farmus.kr` 은 www로 포워딩합니다.
10. 관리자 주소는 `https://www.farmus.kr/admin` 입니다. 글은 저장 즉시 이야기, 공지, 브랜드 화면에 반영되고 다시 빌드하지 않습니다.

로컬에서 확인하려면 `.dev.vars` 에 `ADMIN_PASSWORD` 와 `SESSION_SECRET` 을 넣고 `npm run db:apply` 다음 `npm run build && npm run pages` 입니다. `.dev.vars` 는 깃에 올리지 않습니다.

## 디렉터리

- `src/pages` 메뉴 페이지
- `src/data` 이전 사이트에서 정리한 글과 이미지 목록
- `src/data/profile.json` 홈·회사소개·농업매니지먼트의 글(소개, 두 사람 이야기, 사업 영역, 연혁). 회사소개서와 같은 내용으로 맞춥니다.
- `public/media` 가로 1600px 이하로 줄인 WebP
- `public/brand` 기존 farmus 워드마크. 헤더는 `wordmark-green.png`, 푸터는 흰 글자 버전입니다.
- `server/instagram.mjs` 인스타그램 사진 조회와 토큰 갱신. 비밀은 없습니다.
- `.github/workflows/refresh-instagram-token.yml` 장기 토큰 주간 갱신.

## 유튜브 최근 영상 (자동 업데이트)

홈의 「유튜브 최근 영상」, 이야기의 FARMUS TV, 청년여수영농조합법인 줄은 모두 `/api/youtube` 목록을 씁니다.

- Worker 예약 작업이 **1분마다**(API 키가 없으면 10분마다) 유튜브에서 새 목록을 받아 D1(`youtube_cache`)에 저장합니다 (`wrangler.toml` 의 `[triggers]`).
- 받는 순서: YouTube Data API(`YOUTUBE_API_KEY` 가 있을 때) → RSS(채널) → RSS(업로드 재생목록). 유튜브 RSS는 Cloudflare 같은 서버에서 읽으면 가끔 404/500을 돌려주므로, 한 곳이 막혀도 다음 경로로 넘어가고, 다 막히면 **마지막으로 성공한 목록**을 그대로 보여 줍니다.
- 상태 확인: 브라우저 개발자 도구에서 `/api/youtube` 응답 머리글 `x-youtube-updated`(마지막 성공 시각), `x-youtube-source`(받은 경로), `x-youtube-error`(최근 실패 이유)를 봅니다.

### 가장 확실하게: YouTube Data API 키 넣기 (권장)

1. [Google Cloud 콘솔](https://console.cloud.google.com/) → 프로젝트 만들기 → **API 및 서비스 → 라이브러리**에서 **YouTube Data API v3** 사용 설정.
2. **사용자 인증 정보 → API 키 만들기**. 키 제한에서 API를 YouTube Data API v3 로만 제한합니다.
3. Cloudflare 대시보드 → Workers & Pages → `farmus-kr` → **설정 → 변수 및 비밀**에 `YOUTUBE_API_KEY` 를 **비밀(Secret)** 로 추가합니다.
4. 하루 무료 할당량(10,000)에 1분마다 2씩, 하루 약 2,900을 쓰므로 충분합니다. 키는 저장소에 절대 넣지 않습니다.
