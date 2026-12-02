# 기능 구현 계획서 — V2-B 편입기업 위험 분석

## 1. 기준과 작업 경계

| 항목 | 내용 |
|---|---|
| 요구사항 | [V2-B](v2-b-requirements-v2.md) |
| 기능 분해 | [V2-B 기능 분해](v2-b-function-breakdown-v2.md) |
| MVP | [V2-B MVP](v2-b-mvp-plan-v2.md) |
| 구조/API | [V2-B 구조 설계](v2-b-project-structure-v2.md) |
| 작업 모드 | 문서화된 구현 순서만 작성. 실제 코드/DB/API/모델 실행은 하지 않음 |
| 시행 규칙 | 실제 작업 시 한 번에 하나의 `V2B-F-*`를 선택하고 계약/T-ID부터 구현한다. |

## 2. 절대 추천 차단 조건

ETF 후보는 공식 편입 관계·기준일·출처가 확인되고, 편입 비중 100%가 기업 또는 확인된 비기업 자산으로 대사되며, 모든 기업의 필수 지표/기업 뉴스 판정/사건 근거/위험 계산이 완료된 경우에만 V2-B 추천 목록에 들어간다. 회사 한 곳이라도 자료 부족·조회 실패·부분 분석·동명/계열사 미확인·`insufficient`·판정 오류가 남으면 해당 ETF를 추천 목록에서 제외한다. 제외사유는 별도 진단에 보존하고 V1 및 V2-A 결과는 바꾸지 않는다.

실제 지표·뉴스·구성 출처 권리/필드/계정/한도와 위험 정책이 승인 전이면 `eligible`을 생성하지 않는다. fixture를 쓴 시연은 실제 시장 데이터 추천과 분리해 표시한다.

## 3. 단계별 구현 작업표

| 순서 | F-ID | 구현 단위 | 입력 → 출력 | 완료 기준 | 실패/복구 | T-ID |
|---|---|---|---|---|---|---|
| 1 | V2B-F-01 | V1/V2-A reference adapter | V1 result + V2-A run → read-only refs | 기존 후보·점수·순위/뉴스가 변경 없이 연결 | 참조 ID 오류면 V2-B 중단, 앞선 결과 그대로 | T-33 |
| 2 | V2B-F-02 | 공식 구성 source adapter | 후보 ID/as-of → holdings snapshot | 공식 출처 문서/기준일/요청 ID를 남김 | API 미확인·실패면 eligible 없음 | T-34 |
| 3 | V2B-F-03 | holdings parser/weight audit | snapshot rows → normalized assets + total | 편입 전량 합계·단위·중복이 정책 범위에서 일치 | 합계 오류/부분 페이지면 후보 제외 | T-35 |
| 4 | V2B-F-04~05 | entity resolver/asset classifier | 공식 ID/분류 → company/non-company | 동명/계열사 충돌 없고 자산 100% 분류 | 이름 추론/미분류 잔여면 후보 제외 | T-36,T-37 |
| 5 | V2B-F-06 | financial statement + metric quality gate | entity ID → verified statement/metrics | 최신 정정본·필수 계정·단위·기간·연결/별도·기업 ID 일치 | 재무제표 누락/필수 값 불명확이면 기업 및 ETF 추천 제외 | T-38 |
| 6 | V2B-F-07~08 | company news identity gate + Decisions | entity ID/article → company identified → direct/not_direct/insufficient | 공식 편입 기업 ID로 확인되는 기사만 목록/근거/모델 입력에 포함; 입력 범위 안의 근거 검증 | 기업 식별 불가 기사는 제외; 필수 뉴스 판정 오류·insufficient면 후보 제외 | T-39 |
| 7 | V2B-F-09 | event grouping/status | direct articles → event clusters | 사건별 원기사/정정/해소/상반 출처 연결 | 사건 분류 모호하면 후보 제외 | T-40 |
| 8 | V2B-F-10~12 | versioned calculation policy | metrics/events → normalized nonduplicated risk inputs | 단위/방향/가중치 합/중복 반영 검증 | 결측 0 대체·임의 재배분 금지, policy 누락 차단 | T-41,T-42 |
| 9 | V2B-F-13 | eligibility gate | all asset/entity/source/metric/news states → eligible/excluded | incomplete 상태가 1개라도 있는 ETF는 eligible 아님 | 사유코드·기업 ID·비중을 진단에 기록 | T-43,T-45 |
| 10 | V2B-F-14~15 | weighted summary and UI | eligible company scores+weights → candidate summary | 모든 기업에 비중·근거 연결, 추천/제외 목록 분리 | partial result는 추천 합계에서 배제 | T-44,T-46 |
| 11 | V2B-F-16~17 | security/budget/V3/retention | approved policy + run result → protected result | V1/V2-A 유지, V3 stable contract, 비밀 미노출 | 예산·권한 미승인 provider 차단 | T-47~T-49 |
| 12 | V2B-F-18 | stock valuation warning | verified company statement + same-basis-date KRX stock price → stock warning | 승인 산식·비교집단·임계값 적용, 주식별 근거·날짜 표시 | 정책 미승인·가격/재무 기준 불일치면 경고/추천 산출 차단 | T-50 |

## 4. API 계약 후보

구체적인 외부 provider 요청 스키마는 명세 미확인이라 확정할 수 없다. 아래는 내부 API 제안이며 고정 자료 fixture를 실 API와 혼동하지 않는다.

### 요청 후보

```json
{
  "v1_result_id": "v1-result-id",
  "as_of": "2026-11-27"
}
```

V1 실행 결과의 후보 집합을 Backend에서 읽어온다. 화면에서 기업 편입관계/위험점수를 임의 입력하지 않는다.

### 응답 후보

```json
{
  "run_id": "risk-run-id",
  "v1_result_id": "v1-result-id",
  "status": "completed",
  "eligible_candidates": [
    {
      "candidate_id": "069500",
      "risk_assessment_id": "assessment-id",
      "risk_level": "approved-level",
      "data_completeness": 1.0,
      "analyzed_weight": 1.0,
      "unanalyzed_weight": 0.0,
      "holdings_as_of": "2026-11-27",
      "collected_at": "2026-11-29T10:00:00+09:00",
      "companies": [
        {"entity_id":"official-entity-id","weight":0.08,"risk_assessment_id":"company-risk-id","evidence_ids":["e-1"]}
      ]
    }
  ],
  "excluded_candidates": [
    {"candidate_id":"123450","status":"excluded","reasons":[{"code":"COMPANY_DATA_MISSING","entity_id":"entity-id","weight":0.04}]}
  ]
}
```

예시 필드와 `risk_level` 값은 최종 승인 전 schema가 아니다. 실제 사용자 화면에서 `eligible_candidates`만 V2-B 추천으로 렌더링하며 제외목록은 설명/진단 영역으로 분리한다. 출력 예시는 실제 API 결과가 아니다.

## 5. API/계산 오류 매핑 후보

| 상황 | 상태/추천 가능 | 안내·복구 |
|---|---|---|
| 공식 구성 조회 0건/실패 | holdings unavailable/추천 제외 | 후보 ID·기준일·출처 문제를 안내, 재조회 조건 표시 |
| 비중 합계 불일치/페이지 누락 | holdings invalid/추천 제외 | 원본 자료와 합계 검토; 임의 비중 정규화 금지 |
| 기업 ID 동명/계열사 미결정 | entity mapping failed/추천 제외 | 모호한 연결 사유를 표시, 근거 확인 필요 |
| 필수 지표 자료 부족/단위 불명 | analysis incomplete/추천 제외 | 해당 지표·기업·기준일을 알려 재수집/정책 결정 |
| 기업 뉴스 조회/판정 실패 또는 insufficient | analysis incomplete/추천 제외 | 뉴스 없음과 판정 불가를 구분, 위험 없음 문구 금지 |
| 지표/뉴스 중복 연결 불가 | calculation blocked/추천 제외 | 점수를 낮추거나 더하지 않고 계산 중단 |
| 모든 입력 검증 성공 | completed + eligible | 점수 기준 버전/출처/근거를 같이 표시 |
| V2-B 전체 장애 | V2-B failed, V1/V2-A 유지 | 기존 결과 재조회 또는 재시도 안내 |

## 6. 구현 후 검증 산출물 계획

T-33~50을 `docs/v2-b-test-scenarios-v2.md`에 정리했다. 검증은 구성 fixture, 사전 계산값, 사건 관련성 고정 사례, 추천 차단 상태, 주식별 경고로 분리한다. 구현 코드와 승인 fixture가 없어 실제 결과는 모두 미실행이다.

모델 품질 검토는 최소한 기업 ID 혼동, 제목/요약과 본문 범위 혼동, 사실/의혹/전망 혼동, 정정/상반 기사 누락, 근거 문구 입력 불일치를 포함한다. 고정 fixture 판정은 외부 사실의 진실성이나 실제 API 연동 증거가 아니다.

## 7. 데이터·보안·운영 설계 조건

- 각 provider별 공식 source, 실제 제공 필드, 권한, 호출 한도, 비용, 이용/재배포권, 저장기간, 삭제 절차를 구현 전 문서화한다.
- 호출 budget/timeout/retry/동시성 상한은 출처 계약을 확인하고 승인해야 한다. 상한이 정해지기 전 실제 대량 수집 차단.
- 기사 원문 전체가 필요하다고 가정하지 않는다. 실제 Decisions API로 보낸 title/summary/body 구간과 근거를 추적한다.
- 자격증명·사용자 개인정보·API 키는 브라우저·응답·로그·Git에 넣지 않는다.
- 계산 가능한 위험만 산출한다. 산술·정렬·비중 집계는 코드, 사건/관련성 해석은 승인된 모델 기준을 사용한다.
- 캐시된 기업 분석은 지표 데이터/기준일/정책 버전이 완전히 같을 때만 재사용하고, 비중 합산은 후보별로 다시 계산한다.

## 8. 단계 판정

- 판정: **확인 필요**. 구현 순서와 엄격한 추천 자격 게이트는 정리했으나 출처/API 권한, 지표·가중치 정책, 실제 전량 분석의 비용·시간은 미확인이다.
- 문서 검토: 초안 준비. 실행 검증: **미실행**(코드, DB, 실제 API/모델 호출 없음).
- 구현 시작 조건: D-19~D-30 중 해당 F-ID의 차단 항목을 승인하고, 하나의 기능/T-ID가 지정된 별도 구현 요청.

## 현재 구현 현황 (2026-11-29)

- 실제 ETF V1(`backend/` + `frontend/`)과 V2-A(후보별 NAVER API HUB 뉴스 검색) 기준으로 V2-B 설계 문서(`v2-b-requirements-v2.md`, `v2-b-function-breakdown-v2.md`, `v2-b-mvp-plan-v2.md`, `v2-b-project-structure-v2.md`)의 구조·입력·저장소 경계를 정합화했다.
- `backend/` 내 V2-B 모듈(공식 편입 provider, 기업 ID 해석, 재무/뉴스 수집, 사건 정리, 위험 계산, 100% 완전성 게이트, 주식별 경고)은 **미구현**이며 T-33~50은 미실행이다. (기존 `webapp/`의 공통 상태 화면은 별도 포털로 분리 유지하며 V2-B 구현 대상에서 제외한다.)
- 따라서 현재 V2-B 추천 목록은 생성하지 않는다. 다음 단계로 `V2B-F-01`(V1 결과 `get_readonly()` 연결)부터 단일 F-ID 단위로 구현과 고정 fixture 검증을 진행한다.
