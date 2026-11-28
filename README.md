# LAC 거시경제 데이터와 대시보드

중남미·카리브(Latin America and the Caribbean, LAC) 33개국의 거시경제, 산업 구조, 환율, 무역, 투자, 글로벌 가치사슬(GVC) 지표를 모아 저장하고 GitHub Pages 대시보드로 보여 주는 저장소입니다.

- 대시보드 https://jinawinwin.github.io/LAC/
- 갱신 GitHub Actions가 매주 화요일 06:17(KST)에 자료를 다시 받아 값이 바뀌었을 때만 커밋하고 대시보드를 다시 배포합니다.

## 대상 국가

ECLAC 회원국 기준 33개국을 세 하위지역으로 나눕니다 (`config/countries.csv`).

| 하위지역 | 국가 |
|---|---|
| 남미 (12) | 아르헨티나, 볼리비아, 브라질, 칠레, 콜롬비아, 에콰도르, 가이아나, 파라과이, 페루, 수리남, 우루과이, 베네수엘라 |
| 멕시코·중미 (8) | 멕시코, 벨리즈, 코스타리카, 엘살바도르, 과테말라, 온두라스, 니카라과, 파나마 |
| 카리브 (13) | 앤티가 바부다, 바하마, 바베이도스, 쿠바, 도미니카 연방, 도미니카 공화국, 그레나다, 아이티, 자메이카, 세인트키츠 네비스, 세인트루시아, 세인트빈센트 그레나딘, 트리니다드 토바고 |

비교 국가로 한국, 중국, 미국, 세계를 함께 받습니다 (`config/comparators.csv`).

## 자료 흐름 (stream)

자료는 흐름별로 `data/` 아래 폴더에 나누어 저장합니다. 모든 WDI 파일은 `iso3, year, key, value` 형식의 long 파일입니다.

| 폴더 | 내용 | 출처 | 스크립트 |
|---|---|---|---|
| `data/macro/` | GDP(명목, PPP, 불변), 1인당 GDP, 성장률, 물가, 인구, 실업, 총자본형성, 경상수지, 정부부채, 외환보유액, IMF WEO 전망 | World Bank WDI, IMF WEO | `fetch_wdi.py`, `fetch_weo.py` |
| `data/structure/` | 제조업 부가가치(규모, GDP 비중, 실질 성장률), 중고위기술 제조업 비중, 농업·산업·서비스업 비중, 천연자원 지대, 산업 고용 | World Bank WDI | `fetch_wdi.py` |
| `data/trade/` | 무역 개방도, 재화·서비스 수출입, 상품 수출입, 수출 구성(식료품, 농업 원자재, 연료, 광석·금속, 제조품), ICT·첨단기술 수출, 실행관세율 | World Bank WDI | `fetch_wdi.py` |
| `data/investment/` | FDI 순유입·순유출(금액, GDP 비중), 개인송금, 대외채무 | World Bank WDI | `fetch_wdi.py` |
| `data/fx/` | 공식 환율(연평균), 실질실효환율, PPP 환산계수, 헤알·페소·원 일별·월별·연별 환율, BIS 월별 환율 | WDI, jinawinwin/FRED_Exchange, BIS | `fetch_wdi.py`, `fetch_fx.py` |
| `data/gvc/` | TiVA 후방·전방·GVC 참여율, 산업별 해외 부가가치, 해외 부가가치 원천, 부가가치 목적지 | jinawinwin/OECD_TiVA_GVC (OECD TiVA 2025) | `import_tiva.py` |
| `data/society/` | 지니계수, 극빈층 비율, 인터넷 이용률, 재생에너지 발전 비중, 연구개발비, 물류성과지수 | World Bank WDI | `fetch_wdi.py` |
| `data/panel/` | 국가 × 연도 × 56개 지표 wide 패널, 33개국과 하위지역 집계 | 위 자료로 계산 | `build_panel.py` |

지표 정의, WDI 코드, 단위, 집계 방식은 `config/indicators.csv`에 있습니다. 각 흐름의 출처와 수집 시각은 `data/metadata.json`에 기록됩니다.

### 출처별 메모

- **World Bank WDI** Actions에서는 World Bank Indicators API를 씁니다. API에 닿지 못하면 Gapminder Open Numbers의 WDI 미러(GitHub)로 대신 받습니다. 처음 커밋한 자료는 이 미러(2026년 10월 생성)에서 받은 값입니다.
- **IMF WEO** DataMapper API에서 GDP, 1인당 GDP, 성장률, 물가, 실업, 정부부채, 경상수지 실적과 전망을 받습니다. 쿠바는 WEO에 없습니다. 첫 Actions 실행 뒤에 `data/macro/imf_weo.csv`가 생깁니다.
- **환율** FRED H.10에는 중남미 통화 가운데 헤알과 페소만 있어 jinawinwin/FRED_Exchange 저장소의 값을 가져옵니다. 다른 통화는 WDI 연평균 공식 환율과 BIS 월별 환율(Actions에서 수집)을 씁니다.
- **OECD TiVA** TiVA 2025는 33개국 가운데 아르헨티나, 브라질, 칠레, 콜롬비아, 코스타리카, 멕시코, 페루 7개국만 따로 다룹니다 (1995–2022). jinawinwin/OECD_TiVA_GVC 저장소의 가공 자료를 읽습니다.

## 집계 방법

- 합계 지표(GDP, 제조업 부가가치, FDI 등)는 회원국 값을 더합니다.
- 비율 지표(제조업 비중, FDI/GDP 등)는 분자 합계를 분모 합계로 나눕니다.
- 성장률은 두 해 모두 자료가 있는 회원국의 불변가격 합계로 계산합니다.
- 자료가 있는 회원국의 인구가 지역 인구의 90% 미만인 해는 집계를 비워 둡니다.

## 대시보드 탭

개요, GDP·성장, 1인당 GDP, 환율, 제조업, 무역, 투자·송금, GVC (TiVA), 지표 탐색, 데이터·방법의 10개 탭으로 구성됩니다. 모든 그래프에 표 보기가 있고, 한국어와 영어, 밝은 테마와 어두운 테마를 지원합니다.

## 직접 실행

```bash
pip install -r requirements.txt
python scripts/fetch_wdi.py          # --source api 또는 mirror로 출처 지정
python scripts/fetch_weo.py
python scripts/fetch_fx.py
python scripts/import_tiva.py        # --local 경로로 OECD_TiVA_GVC 로컬 클론 사용 가능
python scripts/build_panel.py
python scripts/build_dashboard.py
cd docs && python -m http.server     # http://localhost:8000
```

R이나 Stata에서는 `data/panel/lac_panel_wide.csv`를 바로 읽으면 됩니다.

## 해석상 유의점

- 지표는 국가 간 연관성을 보여 주며 인과관계를 뜻하지 않습니다.
- 쿠바는 2021년 이후 WDI GDP가 없고, 베네수엘라는 여러 지표가 2010년대 중반 이후 비어 있습니다.
- 베네수엘라와 아르헨티나의 환율 변화율은 화폐개혁과 급격한 절하 때문에 다른 나라와 규모가 다릅니다.
- BoP 기준 FDI 순유입은 신규 투자에서 투자 회수와 기업 간 대출 상환을 뺀 값이므로, 투자철수 분석에는 ECLAC의 구성 항목 자료나 기업 단위 자료를 함께 보는 것이 좋습니다.

---

## English summary

This repository collects macroeconomic, structural, exchange-rate, trade, investment and global value chain indicators for the 33 economies of Latin America and the Caribbean and publishes them as a GitHub Pages dashboard. Data are stored by stream under `data/` (macro, structure, trade, investment, fx, gvc, society, panel). Sources are the World Bank WDI, the IMF World Economic Outlook, FRED H.10 via jinawinwin/FRED_Exchange, BIS exchange rates and OECD TiVA 2025 via jinawinwin/OECD_TiVA_GVC. A weekly GitHub Actions workflow refreshes the data, commits only when values change and redeploys the dashboard. Indicator definitions are in `config/indicators.csv`. The indicators describe associations between economies and do not imply causation.
