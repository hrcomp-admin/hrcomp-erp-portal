HR COMP ERP Portal V1.3 — Dashboard 캐시 우회

대상: hrcomp-admin/hrcomp-erp-portal (기존 V1.1 기준)
1. index.html 및 js/portal.js 백업 후 동일 경로에 교체
2. 포탈만 배포 (delivery, DB, RPC, COMMON, CSS 수정 없음)
3. 포탈을 종료 후 재실행. 필요 시 새 버전 포탈 직접 접속:
   https://hrcomp-admin.github.io/hrcomp-erp-portal/?v=20261205-4

포탈 문서가 로딩될 때마다 Dashboard 주소에 _portal_v 값을 부여합니다.
동일 포탈 문서에서 Dashboard 메뉴를 다시 눌러도 iframe 주소가 같으므로 상세조회/F/UP 화면이 초기화되지 않습니다.
Dashboard 새 탭 열기에도 같은 버전값을 적용하며, 나머지 모듈 URL은 수정하지 않습니다.
권한 있는 기존 DB 메뉴 URL만 사용하는 원칙을 유지합니다.
기존 URL의 다른 query parameter 및 fragment는 보존합니다.
주의: 실제 로그인 및 운영 브라우저 렌더링은 배포 후 확인해야 합니다.
