# 일상픽 랩 · 실속 큐레이션

토스쇼핑 쉐어링크 · 알리익스프레스 어필리에이트 · 쿠팡 파트너스 제휴 링크를 모아 보여 주는 정적 큐레이션 페이지입니다.
GitHub Pages(`main` 브랜치 루트)로 배포되며, 빌드 과정 없이 HTML/CSS/JS/JSON 만으로 동작합니다.

- 라이브: https://terrapulsekorea.github.io/

## 구조

```
.
├── index.html               # 큐레이션 페이지 (모바일 우선, 데스크톱 반응형)
│                            #  · 최상단 제휴(광고) 고지 배너
│                            #  · 상단 고정 테마 탭(전체 / 크리스마스 아이 선물 / AI 안경 / 알리 가성비 픽 / 그 외 실속 픽)
│                            #  · 테마 쇼케이스 섹션 #curation-kids-christmas · #curation-ai-glasses · #curation-ali-picks · #curation-everyday
│                            #  · '그 외 실속 픽'의 플랫폼·카테고리 두 축 필터
│                            #  · 카드 템플릿(<template id="card-template">) · 상세 모달 템플릿(<template id="modal-template">)
├── assets/
│   ├── style.css            # 무채색 미니멀 · 1px 직각 보더 그리드(모바일 2열 / 640px 3열 / 1024px 4열)
│   ├── app.js               # data/affiliates.json 을 읽어 카드 렌더링 + 테마 전환 + 상세 모달
│   └── img/                 # 브랜드 이미지 (프로필 로고·파비콘·OG 이미지)
├── data/
│   └── affiliates.json      # 큐레이션 데이터 (카테고리 5개 + 상품 16건)
├── scripts/
│   └── check-affiliates.mjs # 제휴 고지·링크 속성·카테고리·만료 검증 스크립트
└── README.md
```

## 화면 구성

- 그리드 카드에는 **배지(로켓 내일 / 로켓직구 / 로켓 새벽 / 토스 / 알리) · 브랜드·카테고리 라벨 · 상품명(2줄) · 할인율과 가격 · 에디터 한 줄**만 노출합니다. 긴 설명은 넣지 않습니다.
- 카드를 누르면 상세 모달이 열리고, 큰 이미지 · 추천 대상 · 핵심 포인트 3개 · 구매 전 확인 · 제휴 고지 · 구매 CTA가 나옵니다.
- 카드에 넣는 추가 필드(모두 선택): `label`, `pick`, `badge`, `badgeKind`, `listPrice`, `discountRate`, `points`, `target`, `delivery`, `caution`.
  `badge` 가 없으면 플랫폼 약칭을 쓰고, `listPrice`·`discountRate` 가 없으면 할인 표기를 생략합니다.
  `currency` 가 `USD` 인 항목(알리익스프레스)은 가격·정가 모두 `$` 로 표기합니다.
- 제휴 링크는 상세 모달의 CTA로만 나가며, 항상 `target="_blank" rel="sponsored nofollow noopener"` 입니다.

## 카테고리

시작 카테고리는 두 개이며, `meta.categories` 에서 정의하고 `index.html` 의 카테고리 필터와 1:1 로 맞춥니다.

| id | 라벨 | 범위 |
| --- | --- | --- |
| `daily-deals` | 생필품 특가 | 세제·휴지·주방소모품 등 주기적으로 사는 물건 |
| `digital-appliances` | 디지털·가전 | 충전기·이어폰·소형 가전 등 한 번 사서 오래 쓰는 물건 |

카테고리를 늘리려면 세 곳을 함께 고칩니다: `data/affiliates.json` 의 `meta.categories`, `index.html` 의 카테고리 필터 버튼(`data-filter-category="<id>"`), 그리고 `scripts/check-affiliates.mjs` 의 `REQUIRED_CATEGORIES`(고정할 카테고리만).
항목의 `category` 에는 라벨이 아니라 **id** 를 넣습니다.

## 검증

Node.js 18+ 가 필요합니다(외부 패키지 없음).

```bash
node scripts/check-affiliates.mjs
```

검사 항목:

1. **제휴 고지** — `index.html` 최상단 배너와 `data/affiliates.json` 의 `meta.disclosure` 에 확정적 고지 문구가 그대로 있는지.
   `"받을 수 있음"`, `"받을 수도 있음"`, `"지급받을 수 있음"`, `"제공받을 수 있음"` 같은 불확실한 표현은 오류로 처리합니다.
2. **카드 고지문** — 항목마다 `disclosure` 가 `[광고]` 로 시작하고 플랫폼 표준 문구와 같은지, 알리익스프레스 항목은 `USD` 가격과 환율 안내가 있는지.
3. **제휴 링크 속성** — 모든 제휴 앵커(`<a data-affiliate …>`)와 제휴 도메인 링크에 `target="_blank" rel="sponsored nofollow noopener"` 가 붙어 있는지.
4. **만료** — `expiresAt` 이 지난 항목은 오류, 7일 이내 만료 예정 항목은 경고
   (`CHECK_EXPIRY_DAYS=14 node scripts/check-affiliates.mjs` 로 경고 기준일 변경 가능).
5. **카테고리** — `meta.categories` 에 생필품 특가 / 디지털·가전이 있는지, `index.html` 의 카테고리 필터 버튼이 데이터와 맞는지,
   항목의 `category` 가 정의된 id 인지, 비어 있는 카테고리가 있는지.

종료 코드는 오류가 있으면 `1`, 경고만 있으면 `0` 입니다. 배포 전에 한 번 돌리는 것을 권장합니다.

## 데이터 추가하기

`data/affiliates.json` 의 `items` 배열에 항목을 추가합니다.

```json
{
  "id": "coupang-2026-12-001",
  "title": "상품명",
  "platform": "coupang",
  "category": "digital-appliances",
  "summary": "왜 골랐는지, 아쉬운 점은 무엇인지 2~3문장.",
  "price": 12900,
  "currency": "KRW",
  "priceNote": "2026-12-15 기준",
  "image": "https://.../image.jpg",
  "url": "https://link.coupang.com/a/XXXXXX",
  "ctaLabel": "최저가 확인하기",
  "expiresAt": "2027-01-31",
  "isSample": false,
  "tags": ["주방", "로켓배송"]
}
```

| 필드 | 필수 | 설명 |
| --- | --- | --- |
| `id` | ✔ | 고유 식별자 (중복 불가) |
| `title` | ✔ | 카드 제목 |
| `platform` | ✔ | `toss`, `aliexpress`, `coupang` |
| `category` | ✔ | `meta.categories` 의 id (`daily-deals`, `digital-appliances` …) |
| `summary` | | 추천 이유 / 단점 (최대 4줄 표시) |
| `price` | | 숫자 또는 문자열. `null` 이면 "가격은 링크에서 확인" 으로 표시 |
| `image` | | 이미지 URL. 없으면 플랫폼 이니셜 플레이스홀더 |
| `url` | | 제휴 링크 주소. `null` 이면 버튼이 "제휴 링크 준비 중" 으로 비활성 |
| `disclosure` | ✔ | 카드 하단에 그대로 노출되는 제휴(광고) 고지문. `[광고] …활동으로 일정액의 수수료를 제공받습니다.` |
| `expiresAt` | | 딜 종료일 `YYYY-MM-DD`. 지나면 검증 스크립트가 오류를 냅니다 |
| `rating` · `sold` | | 평점·누적 판매처럼 확인된 값만 카드에 표시 |
| `isSample` | | `true` 이면 카드에 "샘플" 배지가 붙고, 링크·가격을 넣을 수 없습니다 |

- 현재 저장된 항목은 토스쇼핑 쉐어링크 실제 링크 3건(펩시 제로슈거 라임향 60개 · 선착순 특가 · 뷰티 특가),
  알리익스프레스 어필리에이트 실제 상품 5건(R09 스마트 링 USD 20.71 · 타입C 무선 핀 마이크 USD 2.97 · 6-in-1 차량용 충전 어댑터 USD 1.09 · Bomurphy 정밀 니퍼 USD 1.09 · 벨크로 케이블 정리 테이프 USD 1.09),
  쿠팡 파트너스 실제 상품 8건입니다. 샘플 카드는 없습니다.
- 알리 상품은 포털의 `Ad Center` 에서 평점 4.6 이상·누적 판매 5,000 이상(또는 베스트)인 것만 고르고, `rating`·`sold` 에 그 값을 그대로 적습니다.
- 알리익스프레스 항목은 `currency` 를 `USD` 로 두고 확인된 USD 판매가를 적으며, `priceNote` 에 환율·배송 옵션에 따라 원화 결제액이 달라진다는 안내를 넣습니다. 허위 최저가·허위 쿠폰 표기는 넣지 않습니다.
- 샘플 상태에서는 링크가 실제로 열리지 않으므로, 확인되지 않은 가격이나 할인율이 노출되지 않습니다.
- 토스쇼핑은 데스크톱 웹에서 가격을 숨기므로(QR 안내만 표시), 토스 항목의 `price` 는 `null` 로 두고
  `priceNote` 에 "앱·모바일에서 확인" 이라고 적습니다.

## 로컬 미리보기

`fetch` 로 JSON 을 읽기 때문에 `index.html` 을 파일로 직접 열면 목록이 비어 보입니다. 간단한 서버로 여세요.

```bash
python3 -m http.server 8000
# http://localhost:8000
```

## 배포

```bash
git add -A
git commit -m "큐레이션 페이지 추가"
git push origin main
```

GitHub Pages 가 `main` 루트를 서빙합니다. 첫 배포나 설정 변경 후 반영까지 보통 15~45초 걸립니다.

## 운영 원칙

- 제휴 고지 문구는 삭제하거나 약화하지 않습니다(수수료를 "받을 수 있다"는 식의 표현 금지).
- 제휴 링크에는 항상 `rel="sponsored nofollow noopener"` 를 유지합니다.
- 가격·재고는 판매처 기준이며, 종료된 딜은 목록에서 내립니다.
- 광고비를 받고 순위를 올리는 방식의 노출은 하지 않습니다.

## 테마 큐레이션 (2026-12-15)

두 개의 테마 섹션은 `data/affiliates.json` 의 `category` 값으로 묶여 렌더링됩니다. 해당 카테고리는 아래 목록(`#items`)에서 제외해 중복을 만들지 않고, 카테고리 칩은 목록 필터 대신 섹션으로 이동합니다.

| 카테고리 id | 섹션 앵커 | 상품 |
| --- | --- | --- |
| `kids-christmas` | `#curation-kids-christmas` | 캐치티니핑 마이스마트폰 23,690원 · 레고 듀플로 10914 56,680원 · 도블 포켓몬 19,640원 · 레고 마인크래프트 21274 22,400원 |
| `ai-glasses` | `#curation-ai-glasses` | 레이밴 메타 젠2 스카일러 636,870원 · 로키드 AI 스타일 글래스 569,050원 · 엑스리얼 원 프로 L 848,000원 |

- 링크는 모두 쿠팡 파트너스에서 생성한 단축 URL(`https://link.coupang.com/a/...`)입니다.
- 배송 표기는 링크 생성 화면의 배송 배지(로켓 내일 / 로켓직구)를 기준으로 적었습니다.
- 정적 자산은 `assets/style.css?v=...` 처럼 버전 쿼리를 붙여 캐시를 무효화합니다. 수정 시 버전을 올리세요.
