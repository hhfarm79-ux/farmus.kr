export const companyName = "팜어스 주식회사";

export const contact = {
  representative: "윤상현",
  businessNumber: "418-81-28931",
  phone: "070. 8150. 1117",
  phoneHref: "tel:+827081501117",
  hq: "서울시 강남구 역삼로 140",
  branch: "전북 무주군 안성면 덕산로 269",
  hqMap: "https://map.naver.com/p/search/서울시%20강남구%20역삼로%20140",
  branchMap: "https://map.naver.com/p/search/전북%20무주군%20안성면%20덕산로%20269",
};

export const sns = [
  { id: "youtube", en: "YouTube", ko: "유튜브", href: "https://www.youtube.com/@farmuskr" },
  { id: "instagram", en: "Instagram", ko: "인스타그램", href: "https://www.instagram.com/farmuskr" },
  { id: "facebook", en: "Facebook", ko: "페이스북", href: "https://www.facebook.com/us.farm.1" },
  { id: "cafe", en: "Naver Cafe", ko: "네이버 카페", href: "https://cafe.naver.com/farmakers" },
] as const;

export const nav = [
  { href: "/about", en: "ABOUT", ko: "회사소개" },
  { href: "/management", en: "MANAGEMENT", ko: "농업매니지먼트" },
  { href: "/system", en: "SYSTEM", ko: "생산·유통" },
  { href: "/brand", en: "BRAND", ko: "브랜드" },
  { href: "/story", en: "STORY", ko: "이야기" },
  { href: "/community", en: "COMMUNITY", ko: "소통" },
] as const;

export const steps = [
  {
    en: "Grow",
    ko: "재배 관리",
    teaser: "산지 농가와 작물, 재배 방식을 함께 봅니다.",
    body: "고흥의 쌀, 산청의 곶감, 진안의 홍삼, 청정 지역의 표고버섯처럼 팜어스가 다뤄 온 산지가 출발점입니다. 농가의 밭과 재배 방식을 먼저 보고, 그 다음 상품을 정합니다.",
  },
  {
    en: "Make",
    ko: "가공·품질",
    teaser: "도정, 건조, 착즙처럼 먹는 형태로 품질을 맞춥니다.",
    body: "쌀은 백미와 현미로, 과일은 동결건조 칩과 즙으로, 곶감과 건표고는 선물세트로 정리합니다. 브랜드 자료에 적힌 3無처럼 생산 방식을 상품 설명에 남깁니다.",
  },
  {
    en: "Brand",
    ko: "패키지·브랜딩",
    teaser: "이름, 상표, 패키지로 산지의 작물이 상품이 됩니다.",
    body: "네이밍, 캐릭터, 상표등록, 포장이 이 단계입니다. 예전 사이트의 디자인 작업은 여기에 속한 사례로 모아 두었습니다. 포장 자체가 목적이 아니라, 산지에서 식탁으로 가는 길의 한 칸입니다.",
  },
  {
    en: "Sell",
    ko: "판매·유통",
    teaser: "협업 채널을 통해 식탁까지 이어집니다.",
    body: "소포장 쌀, 선물세트, 스틱과 즙처럼 매장·방앗간·카페·로컬푸드에 맞게 기획된 상품이 이 단계의 결과입니다.",
  },
] as const;

// 청년여수영농조합법인 이름 표기: 한글은 .yeosu-name(자간 넓게), 영문은 아래 이름을 씁니다.
export const yeosu = { ko: "청년여수영농조합법인", en: "NEXT YEOSU AGRO" } as const;

export const storyNav = [
  { href: "/story", label: "전체" },
  { href: "/story/notices", label: "공지사항" },
  { href: "/story/tv", label: "FARMUS TV" },
  { href: "/story/organic", label: "ORGANIC STORY" },
  { href: "/story/yeosu", label: "청년여수영농조합법인", className: "yeosu-name" },
  { href: "/story/farmers", label: "Farm & Farmers" },
] as const;
