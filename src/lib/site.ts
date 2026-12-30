export const companyName = "팜어스 주식회사";

export const contact = {
  representative: "윤상현",
  businessNumber: "418-81-28931",
  phone: "070. 8150. 1117",
  phoneHref: "tel:+827081501117",
  email: "farmus@farmus.kr",
  emailHref: "mailto:farmus@farmus.kr",
  hq: "서울시 강남구 역삼로 140",
  branch: "전북 무주군 안성면 덕산로 269",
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
  { href: "/airom", en: "AIROM", ko: "에어롬" },
  { href: "/brand", en: "BRAND", ko: "브랜드" },
  { href: "/story", en: "STORY", ko: "이야기" },
  { href: "/community", en: "COMMUNITY", ko: "소통" },
] as const;

// 청년여수영농조합법인 이름 표기: 한글은 .yeosu-name(자간 넓게), 영문은 아래 이름을 씁니다.
export const yeosu = { ko: "청년여수영농조합법인", en: "NEXT YEOSU AGRO" } as const;

export const storyNav = [
  { href: "/story", label: "전체" },
  { href: "/story/tv", label: "팜어스 농업매니지먼트" },
  { href: "/story/airom", label: "AIROM" },
  { href: "/story/organic", label: "ORGANIC STORY" },
  { href: "/story/yeosu", label: "청년여수영농조합법인", className: "yeosu-name" },
  { href: "/story/farmers", label: "Farm & Farmers" },
] as const;
