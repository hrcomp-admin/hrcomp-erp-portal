HR COMP ERP PORTAL + Dashboard V1.1

수정 대상: hrcomp-admin/hrcomp-erp-portal 루트 index.html 1개

운영 GitHub 저장소에 V1의 js/portal.js 및 css/portal-dashboard.css가 등록된 것을 확인하였습니다.
화면에 구형 JS 메뉴(열기 ↗)가 표시되어 HTML/JS 캐시 혼용이 의심됩니다.
index.html의 두 리소스 URL에 버전 쿼리를 추가하여 새 파일을 요청합니다.

1. 기존 index.html을 백업한 후 이 파일로 교체하고 포탈만 배포합니다.
2. Pages 배포 완료 후 포탈을 다시 열고 Ctrl+F5를 실행합니다. 필요하면 일반 브라우저에서 https://hrcomp-admin.github.io/hrcomp-erp-portal/?v=20261205-2 로 접속합니다.
3. Dashboard 자동 표시, 메뉴 그룹 접기/펼치기, 전체 화면 스크롤 제거를 확인합니다.
4. 화면이 계속 준비 중이면 F12 콘솔 및 Network의 portal.js?v=20261205-2 응답을 확인합니다.

기존 JS/CSS 및 DB/RPC, delivery, COMMON, 개별 모듈 변경 없음.
실제 로그인 환경의 동작은 배포 후 확인해야 합니다.
