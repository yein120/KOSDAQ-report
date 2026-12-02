"""Product-name/index taxonomy for the full KRX listed ETF universe.

This is a navigation aid, not an official holdings or regulatory classification.
One ETF may match several categories. Unmatched ETFs remain visible under other.
"""
from __future__ import annotations

import re

GROUPS = [
    {"id": "markets", "label": "시장 · 지역"},
    {"id": "technology", "label": "기술 · 성장산업"},
    {"id": "industry", "label": "산업 · 소비"},
    {"id": "strategy", "label": "투자전략"},
    {"id": "assets", "label": "채권 · 대체자산"},
    {"id": "structure", "label": "상품구조 · 기타"},
]

def _category(id, label, group, keywords, description):
    return {"id": id, "label": label, "group": group, "keywords": keywords, "description": description}

CATEGORIES = [
    _category("korea", "국내 시장 · 대표지수", "markets", ["코스피", "코스닥", "KOSPI", "KOSDAQ", "KRX", "200", "150", "Korea", "코리아", "KTOP", "Top5Plus"], "코스피·코스닥·MSCI Korea 등 국내 시장과 대표지수"),
    _category("us", "미국", "markets", ["미국", "나스닥", "NASDAQ", "S&P", "다우", "US테크"], "미국 시장·기업에 투자하는 상품"),
    _category("china", "중국 · 홍콩", "markets", ["중국", "차이나", "홍콩", "항셍", "HSCEI", "CSI", "China", "심천"], "중국·홍콩 시장"),
    _category("japan", "일본", "markets", ["일본", "니케이", "NIKKEI", "TOPIX", "Japan"], "일본 시장"),
    _category("emerging", "인도 · 신흥국", "markets", ["인도", "베트남", "브라질", "신흥", "인도네시아", "대만", "멕시코", "인디아", "Nifty", "India", "Emerging", "러시아", "라틴"], "인도·아시아 및 신흥국 시장"),
    _category("global", "글로벌 · 선진국", "markets", ["글로벌", "월드", "선진국", "유럽", "유로", "독일", "프랑스", "영국", "호주", "캐나다", "World", "Global", "STOXX"], "여러 국가 및 선진국 시장"),
    _category("semiconductor", "반도체", "technology", ["반도체", "Semiconductor", "필라델피아"], "반도체 설계·제조·장비"),
    _category("ai_robotics", "AI · 로봇", "technology", ["인공지능", "AI", "로봇", "로보틱", "Robot", "휴머노이드"], "AI·자동화·로봇 산업"),
    _category("it_software", "IT · 소프트웨어", "technology", ["IT", "테크", "소프트웨어", "인터넷", "클라우드", "사이버", "보안", "플랫폼", "빅테크", "정보기술", "게임", "메타버스", "Tech", "디지털", "5G", "e커머스"], "정보기술·인터넷·디지털 산업"),
    _category("secondary_battery", "2차전지 · 배터리", "technology", ["2차전지", "이차전지", "배터리", "리튬", "Battery"], "배터리·소재·장비"),
    _category("automotive", "자동차 · 모빌리티", "industry", ["자동차", "모빌리티", "전기차", "자율주행", "수소차", "Automotive", "스마트카"], "자동차·전기차·이동 수단"),
    _category("bio_healthcare", "바이오 · 헬스케어", "industry", ["바이오", "헬스케어", "제약", "의료", "Bio", "Healthcare"], "의약품·의료·건강 산업"),
    _category("finance", "금융 · 은행", "industry", ["금융", "은행", "보험", "증권", "파이낸셜", "Finance"], "은행·보험·증권 등 금융업"),
    _category("industrial", "조선 · 기계 · 운송", "industry", ["조선", "기계", "중공업", "산업재", "해운", "운송", "항공", "물류", "설비투자"], "중공업·제조·운송 산업"),
    _category("defense_space", "방산 · 우주", "industry", ["방산", "방위", "우주", "스페이스", "에어로", "Defense", "Space"], "방위산업·우주항공"),
    _category("energy", "에너지 · 전력", "industry", ["에너지", "원자력", "원전", "전력", "태양광", "풍력", "수소", "Energy"], "에너지·발전·전력 인프라"),
    _category("eco_friendly", "친환경 · ESG", "industry", ["친환경", "탄소", "신재생", "ESG", "기후", "그린", "클린", "환경", "Clean"], "환경·기후·지속가능성"),
    _category("materials", "철강 · 화학 · 소재", "industry", ["철강", "화학", "소재", "금속", "구리", "알루미늄"], "기초 소재·철강·화학 산업"),
    _category("consumer", "소비재 · 유통", "industry", ["소비", "유통", "화장품", "뷰티", "음식료", "식품", "패션", "럭셔리", "명품", "여행", "레저", "호텔", "푸드", "골프", "농업", "e커머스"], "필수·경기소비재와 생활 서비스"),
    _category("k_content", "콘텐츠 · 미디어", "industry", ["콘텐츠", "미디어", "엔터", "K컬처", "K-컬처", "방송", "통신", "Content", "KPOP", "웹툰", "드라마"], "문화·엔터테인먼트·커뮤니케이션"),
    _category("dividend", "배당", "strategy", ["배당", "Dividend"], "고배당·배당성장·배당지수"),
    _category("covered_call", "커버드콜", "strategy", ["커버드콜", "Covered Call", "CoveredCall", "타겟프리미엄", "프리미엄분배"], "콜옵션 매도 결합 전략"),
    _category("factor", "가치 · 성장 · 팩터", "strategy", ["가치", "밸류", "성장", "모멘텀", "퀄리티", "저변동", "로우볼", "동일가중", "Value", "Growth", "Momentum", "Quality", "팩터", "블루칩", "주도업종", "우량업종", "동학개미", "수출주", "내수주"], "가치·성장·변동성·스타일 전략"),
    _category("business_groups", "기업그룹 · 지주회사", "strategy", ["그룹", "지주회사", "버크셔"], "기업집단·그룹주·지주회사에 투자하는 상품"),
    _category("active", "액티브", "strategy", ["액티브", "Active"], "액티브 운용 상품"),
    _category("allocation", "자산배분 · 혼합", "strategy", ["혼합", "자산배분", "TDF", "TRF", "올웨더", "멀티에셋", "채권혼합", "주식혼합"], "주식·채권 혼합과 자산배분"),
    _category("government_bond", "국채 · 우량채", "assets", ["국채", "국고채", "통안채", "종합채권", "우량채", "국공채", "Treasury", "물가채"], "국채·종합채권·우량채권"),
    _category("corporate_bond", "회사채 · 크레딧", "assets", ["회사채", "크레딧", "하이일드", "단기채권", "채권", "Bond"], "회사채·신용채권 및 채권형 상품"),
    _category("cash", "금리 · 단기자금", "assets", ["CD금리", "KOFR", "SOFR", "머니마켓", "초단기", "단기자금", "금리", "MMF"], "금리·현금성·단기자금 운용"),
    _category("commodities", "금 · 원자재", "assets", ["골드", "금현물", "금선물", "은선물", "원자재", "원유", "WTI", "구리", "농산물", "Gold", "Commodity", "금은", "금액티브"], "귀금속·에너지·원자재"),
    _category("currency", "통화 · 환율", "assets", ["달러선물", "엔선물", "위안", "통화", "달러인덱스", "환율"], "통화·환율 추종 상품"),
    _category("real_estate", "리츠 · 인프라", "assets", ["리츠", "부동산", "인프라", "REIT", "데이터센터", "건설"], "리츠·부동산·인프라 자산"),
    _category("leveraged", "레버리지", "structure", ["레버리지", "2X", "3X", "2배", "Leverage"], "배율 추종 구조 · 손실 확대에 유의"),
    _category("inverse", "인버스", "structure", ["인버스", "Inverse", "곱버스"], "역방향 추종 구조 · 장기 보유 성과 차이 유의"),
    _category("synthetic", "합성", "structure", ["합성", "Synthetic"], "스왑 등 합성 복제 구조 · 거래상대방 위험 확인"),
    _category("other", "기타 · 분류 확인", "structure", [], "다른 분류에 매칭되지 않은 ETF도 빠짐없이 포함"),
]
CATEGORY_IDS = {item["id"] for item in CATEGORIES}

def keyword_matches(keyword: str, text: str) -> bool:
    if keyword.isascii() and keyword.isalnum():
        boundary = "A-Za-z" if keyword.isalpha() else "A-Za-z0-9"
        return re.search(rf"(?<![{boundary}]){re.escape(keyword)}(?![{boundary}])", text, re.I) is not None
    return keyword.casefold() in text.casefold()

def classify_etf(name: str, index_name: str | None = None) -> list[dict[str, str]]:
    matches = []
    for category in CATEGORIES:
        for field, text in [("상품명", name), ("기초지수", index_name or "")]:
            keyword = next((k for k in category["keywords"] if keyword_matches(k, text)), None)
            if keyword:
                matches.append({"category_id": category["id"], "field": field, "matched_keyword": keyword, "matched_text": text})
                break
    # Numeric index keywords alone must not classify overseas/bond/structured ETFs as Korean broad indices.
    overseas = {"us", "china", "japan", "emerging", "global"}
    if any(m["category_id"] in overseas for m in matches):
        matches = [m for m in matches if m["category_id"] != "korea" or m["matched_keyword"] not in {"200", "150"}]
    if not matches:
        matches.append({"category_id": "other", "field": "상품명", "matched_keyword": "기타", "matched_text": name})
    return matches
