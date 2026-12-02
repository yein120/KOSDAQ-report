import sys
import unittest
from dataclasses import replace
from datetime import date,timedelta
from pathlib import Path
from unittest.mock import patch

BACKEND=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(BACKEND))
from pydantic import ValidationError
from app.api.schemas.recommendations import RecommendationRequest,RecommendationResult
from app.core.taxonomy import CATEGORIES,classify_etf
from app.providers.krx_client import ETFDailyRecord
from app.services.performance import cumulative_returns,subtract_months
from app.services.recommendation_service import RecommendationService

class MemoryRepository:
    def save(self,result): self.result=result

def record(day,code='A',name='KODEX 반도체',price=100):
    return ETFDailyRecord(day,code,name,price,price,1000000000,100000000000,name+' 지수')

class Checks(unittest.TestCase):
    def test_calendar_anchor_and_missing_exact_session(self):
        end=date(2026,11,30); anchor=date(2026,10,30)
        rows=[record(anchor,price=100),record(end,price=120)]
        values=cumulative_returns(rows,end,[anchor,end])
        self.assertEqual([x['months'] for x in values],[1,3,6,9,12])
        self.assertEqual(values[0]['value'],20)
        self.assertIsNone(values[1]['value'])
        # A missing price on the market's actual anchor must not use an older ETF quote.
        older=date(2026,10,29)
        self.assertIsNone(cumulative_returns([record(older),record(end)],end,[older,anchor,end])[0]['value'])
        self.assertEqual(subtract_months(date(2024,3,31),1),date(2024,2,29))

    def test_category_coverage_and_overlap(self):
        ids=lambda name: {v['category_id'] for v in classify_etf(name)}
        self.assertTrue({'us','semiconductor'} <= ids('TIGER 미국필라델피아반도체'))
        self.assertTrue({'government_bond','leveraged'} <= ids('미국 국채 레버리지'))
        self.assertEqual(ids('분류키워드없는ETF'),{'other'})
        self.assertNotIn('korea',ids('미국 S&P 200'))
        self.assertEqual(len(CATEGORIES),len({c['id'] for c in CATEGORIES}))

    def test_multiselect_validation(self):
        payload=RecommendationRequest(options_version='v2.0.0',theme_ids=['semiconductor','finance','finance'],risk_profile_id='balanced')
        self.assertEqual(payload.theme_ids,['semiconductor','finance'])
        self.assertEqual(RecommendationRequest(options_version='v2.0.0',risk_profile_id='balanced').theme_ids,[])
        with self.assertRaises(ValidationError): RecommendationRequest(options_version='v2.0.0',theme_ids=['invalid'],risk_profile_id='balanced')

    def test_real_service_or_filter_and_price_returns(self):
        as_of=date(2026,11,30)
        days=[]; cursor=date(2025,11,14)
        while cursor<=as_of:
            if cursor.weekday()<5: days.append(cursor)
            cursor+=timedelta(days=1)
        all_rows=[]
        for i,day in enumerate(days):
            all_rows.extend([record(day,'A','KODEX 반도체',100+i*.1),record(day,'B','TIGER 은행',200+i*.2),record(day,'C','미국 국채',300+i*.1)])
        class Client:
            def fetch_history(self,start,end):
                from datetime import datetime,timezone
                return [r for r in all_rows if start<=r.base_date<=end],datetime.now(timezone.utc),{}
        service=RecommendationService(Client(),MemoryRepository())
        with patch.object(service,'latest_snapshot',return_value=([r for r in all_rows if r.base_date==as_of],None)):
            result=service.recommend(RecommendationRequest(options_version='v2.0.0',theme_ids=['semiconductor','finance'],risk_profile_id='balanced'))
        validated=RecommendationResult.model_validate(result)
        self.assertEqual({r.etf_code for r in validated.candidates},{'A','B'})
        self.assertTrue(all(len(c.cumulative_returns)==5 for c in validated.candidates))
        self.assertTrue(all(v.value is not None for c in validated.candidates for v in c.cumulative_returns))
        for candidate in validated.candidates:
            metric=next(m for m in candidate.metrics if m.id=='return')
            annual=next(v for v in candidate.cumulative_returns if v.months==12)
            self.assertEqual(metric.value,annual.value)
        self.assertNotIn('investment_amount',result['request_summary'])
        self.assertNotIn('investment_period_id',result['request_summary'])

    def test_news_aliases_complete_pair_and_cap(self):
        from app.providers.naver_news_client import NaverNewsClient,NaverNewsError
        from app.core.config import naver_api_hub_key_id,naver_api_hub_key
        import os
        with patch.dict(os.environ,{'NAVER_API_HUB_KEY_ID':'','NAVER_API_HUB_KEY':'','NAVER_CLIENT_ID':'test-id','NAVER_CLIENT_SECRET':'test-secret'}):
            self.assertEqual(naver_api_hub_key_id(),'test-id')
            self.assertEqual(naver_api_hub_key(),'test-secret')
        with patch.dict(os.environ,{'NAVER_API_HUB_KEY_ID':'partial','NAVER_API_HUB_KEY':'','NAVER_CLIENT_ID':'test-id','NAVER_CLIENT_SECRET':'test-secret'}):
            with self.assertRaises(NaverNewsError) as error: NaverNewsClient().search('ETF')
            self.assertEqual(error.exception.code,'NAVER_CREDENTIALS_MISSING')


    def test_kosdaq_stock_news_uses_v1_stock_code_and_official_name(self):
        from datetime import datetime, timezone
        from app.api.routes import kosdaq

        stock_rows = {"stocks": [{"code": "123456", "name": "실제 기업", "industry_label": "IT"}]}
        search_result = {
            "last_build_date": "2026-12-02T00:00:00Z",
            "received_at": datetime.now(timezone.utc),
            "total": 1,
            "items": [{
                "title": "실제 기업 관련 공시",
                "originallink": "https://news.example.com/article/1",
                "link": "https://news.example.com/article/1",
                "description": "네이버 검색 요약",
                "pubDate": "Tue, 02 Dec 2026 09:00:00 +0900",
            }],
        }
        with patch.object(kosdaq.service, "stocks", return_value=stock_rows):
            with patch.object(kosdaq.news_client, "search", return_value=search_result) as search:
                response = kosdaq.stock_news("123456")

        search.assert_called_once_with("실제 기업")
        self.assertEqual(response.stock_code, "123456")
        self.assertEqual(response.official_name, "실제 기업")
        self.assertEqual(response.status, "completed")
        self.assertLessEqual(len(response.items), 3)

    def test_kosdaq_stock_news_rejects_unmatched_candidate_code(self):
        from app.api.routes import kosdaq
        from fastapi import HTTPException

        with patch.object(kosdaq.service, "stocks", return_value={"stocks": []}):
            with self.assertRaises(HTTPException) as error:
                kosdaq.stock_news("999999")
        self.assertEqual(error.exception.status_code, 404)

if __name__=='__main__': unittest.main(verbosity=2)
