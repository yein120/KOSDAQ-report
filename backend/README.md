# ETF Lens · ETF 리서치

국내 상장 전체 ETF를 시장·지역, 기술·성장산업, 산업·소비, 투자전략, 채권·대체자산, 상품구조로 탐색하고 비교하는 로컬 웹앱입니다. 기존 국내주식형 전용·단일 테마·투자금 필터를 이번 화면 개편에서 전체 ETF·복수 분류로 변경했습니다.

## 실행

Python 3.10 이상을 사용합니다. 최초 설치 시 프로젝트 루트에서:

```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

`backend/.env`에 KRX 키와 NAVER API HUB 인증정보를 설정합니다. 기존 설정 파일을 예제 파일로 덮어쓰지 마세요.

백엔드 터미널:

```powershell
cd "C:\Users\INNOGRID\Documents\Finance-Report\backend"
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

별도 프론트엔드 터미널:

```powershell
cd "C:\Users\INNOGRID\Documents\Finance-Report\frontend"
py -m http.server 5500 --bind 127.0.0.1
```

화면: http://127.0.0.1:5500/ · API 문서: http://127.0.0.1:8000/docs

다른 백엔드 포트를 쓰면 프론트엔드 주소에 `?api_port=8001`처럼 지정합니다. 프론트엔드 origin은 `FRONTEND_ORIGIN`과 같아야 합니다.

## 화면과 비교 기준

- 첫 화면: 투자금·투자기간 입력 없이 6개 큰 분류 아래 36개 세부 분류를 복수 선택합니다. 선택하지 않으면 전체 ETF이며, 선택한 분류 중 하나 이상 일치하면 포함합니다.
- 분류는 실제 KRX 전종목의 상품명·기초지수 키워드에 따릅니다. 편입종목 기준의 공식 업종 분류는 아닙니다. 여러 분류에 같은 ETF가 포함될 수 있으며 미매칭 상품은 기타에 포함합니다.
- 국내·해외자산, 채권·원자재, 레버리지·인버스·합성 ETF도 포함합니다. 상품구조는 별도로 표시하며 같은 위험이라고 취급하지 마세요.
- 비교 지표는 공통 최근 12개월로 계산합니다. 성향에 따른 기존 6개 지표 가중치와 최대 5개 상대 비교 후보를 유지합니다. 신규 상장 등으로 12개월 이력·필수 지표가 부족하면 비교 후보에서 제외합니다.
- 두 번째 화면: 1·3·6·9·12개월 누적 가격수익률 표, 후보별 정량지표와 관련 뉴스 최대 3건을 표시합니다.
- 수익률은 `(기준일 종가 / 월 단위 시작일의 직전 또는 당일 거래 종가 - 1) × 100`입니다. 휴장일은 직전 거래일을 사용합니다. 실제 거래일의 ETF 가격이 빠졌다면 임의 보간하지 않고 자료 부족으로 표시합니다.
- 분배금 재투자·세금·수수료·분할 조정은 포함하지 않습니다. 총수익률이나 연환산 수익률이 아닙니다.
- 진행 중인 당일 장은 제외하고 전일까지 최근 거래일을 찾습니다. 첫 비교는 12개월 일별 원자료를 조회하므로 수 분 걸릴 수 있습니다. 해당 프로세스에서 일별 자료를 메모리 재사용하며 서버 재시작 시 비워집니다.

## 네이버 뉴스

API HUB 주소는 `https://naverapihub.apigw.ntruss.com/search/v1/news`입니다.

- 권장 설정: `NAVER_API_HUB_KEY_ID`, `NAVER_API_HUB_KEY`
- 호환 이름: `NAVER_CLIENT_ID`, `NAVER_CLIENT_SECRET`
- 두 이름 모두 **API HUB에서 발급한 인증정보**를 의미합니다. 옛 Developers 키를 API HUB 키로 변환하는 기능은 아닙니다.
- HUB 이름 중 하나라도 설정하면 해당 이름의 완전한 한 쌍이 필요합니다. 서로 다른 이름의 키를 섞지 않습니다.
- 결과 화면에서 ETF 공식 상품명으로 자동 조회하고 날짜순 최대 3건을 표시합니다. ‘다시 조회’와 네이버 뉴스 검색 링크를 제공합니다.
- 검색 0건·키 미설정·인증 실패·통신 실패를 구분해 표시하며 빈 뉴스로 숨기지 않습니다.
- 뉴스는 검색결과이며 기사별 ETF 직접 관련성을 별도로 판정하지 않습니다. 원문 링크를 제공하고 기사 결과를 DB나 AI에 저장·전송하지 않습니다.

공식 명세: https://api.ncloud-docs.com/docs/naver-api-hub-search-news

## API 계약 변경

경로 `/api/v1`은 기존 연결을 유지합니다. 요청 선택지·계산 규칙 버전은 `v2.0.0`입니다.

```json
{
  "options_version": "v2.0.0",
  "theme_ids": ["semiconductor", "dividend"],
  "risk_profile_id": "balanced"
}
```

`investment_amount`, `investment_period_id`, 단일 `theme_id`는 새 요청에서 제거했습니다. `theme_ids: []`는 전체 ETF입니다. 저장된 과거 결과 조회는 유지하고, 옛 결과에 없는 기간별 수익률은 생성하지 않습니다.

| Method | Endpoint | 내용 |
| --- | --- | --- |
| GET | `/api/v1/options` | 분류 그룹·세부 분류·성향·버전 |
| GET | `/api/v1/universe` | 최근 거래일 전체 ETF 수·분류별 중복 허용 개수 |
| POST | `/api/v1/recommendations/validate` | 요청 검증 |
| POST | `/api/v1/recommendations` | 전체 유니버스 기반 복수 분류 비교 |
| GET | `/api/v1/recommendations/{result_id}` | 저장 결과 |
| GET | `/api/v1/recommendations/{result_id}/candidates/{etf_code}/news` | 후보별 뉴스 최대 3건 |

SQLite 결과 파일과 `.env`는 커밋하지 않습니다. OpenDART/V2-B 기업 위험 분석은 이번 변경 범위에 포함하지 않습니다. 기존 `webapp/`은 별도의 프로젝트 관리 앱입니다.

## 자동 검증

`backend`에서 실행합니다. 모의 데이터 검증이며 외부 API를 호출하지 않습니다.

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

달력 월·휴장일·가격 결측, 복수 분류의 합집합, 요청 유효성, 12개월 표와 지표 수익률 일치, 뉴스 키 이름 호환 및 부분 설정 거절을 검증합니다.
