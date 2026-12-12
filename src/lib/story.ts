// 이야기 > 전체 화면: 메뉴(게시판)마다 한 줄씩, 최근 글·영상을 보여 줍니다.
// 사진·영상은 비율에 따라 가로(16:9)·세로(9:16)·정사각(1:1) 칸으로 자동으로 보입니다.
// 순서 바꾸기와 고정은 관리자가 /story 화면의 "게시판 설정"에서 정하고 D1(board_settings)에 저장됩니다.
import organic from "../data/organic.json";
import videos from "../data/videos.json";
import company from "../data/company.json";
import youtube from "../data/youtube.json";
import type { LatestVideo } from "./youtube";

export type Ratio = "wide" | "tall" | "square";

export interface StoryItem {
  id: string;
  kind: "video" | "post" | "text";
  title: string;
  date: string;
  href?: string;
  yt?: string;
  img?: string;
  ratio: Ratio;
}

export interface StoryRow {
  key: string;
  label: string;
  href: string;
  desc: string;
  en?: string;
  labelClass?: string;
  /** 관리자 글(D1)에서 읽어 올 게시판 */
  live?: { board: string; category?: string; mode: "replace" | "merge"; order?: "asc" };
  /** 페이지가 열릴 때 /api/youtube 로 최신 영상을 다시 받습니다. 값은 제목 거르기(정규식, 빈 값이면 전부) */
  youtube?: string;
  items: StoryItem[];
}

export const SHOW = 5; // 한 줄에 보이는 개수
const CANDIDATES = 30; // 고정할 글을 고를 수 있게 미리 넣어 두는 개수

export function ratioOf(w?: number, h?: number): Ratio {
  if (!w || !h) return "square";
  const r = w / h;
  if (r >= 1.2) return "wide";
  if (r <= 0.83) return "tall";
  return "square";
}

const ytItem = (v: LatestVideo): StoryItem => ({
  id: `yt:${v.id}`,
  kind: "video",
  title: v.title,
  date: v.published || "",
  yt: v.id,
  ratio: v.short === false ? "wide" : "tall",
});

export const YEOSU_RE = /청년여수/;

export function storyRows(): StoryRow[] {
  const latest = youtube as LatestVideo[];
  return [
    {
      key: "notice",
      label: "공지사항",
      href: "/story/notices",
      desc: "회사의 공고와 소식입니다.",
      live: { board: "notice", mode: "replace" },
      items: [
        {
          id: `notice:${company.notice.slug}`,
          kind: "text",
          title: company.notice.title,
          date: company.notice.date,
          href: `/story/notices/${company.notice.slug}`,
          ratio: "tall",
        },
      ],
    },
    {
      key: "tv",
      label: "FARMUS TV",
      href: "/story/tv",
      desc: "유튜브 채널의 최근 영상입니다.",
      youtube: "",
      items: latest.slice(0, CANDIDATES).map(ytItem),
    },
    {
      key: "organic",
      label: "ORGANIC STORY",
      href: "/story/organic",
      desc: "농업 현장에서 브랜드가 만들어지기까지의 연재입니다.",
      live: { board: "story", category: "organic", mode: "replace", order: "asc" },
      // 연재라서 1편 → 24편 순서로 보여 줍니다.
      items: [...organic].slice(0, CANDIDATES).map((e) => ({
        id: `organic:${e.num}`,
        kind: "post",
        title: `${e.num}. ${e.title}`,
        date: "",
        href: `/story/organic/${e.num}`,
        img: e.images[0]?.src,
        ratio: ratioOf(e.images[0]?.w, e.images[0]?.h),
      })),
    },
    {
      key: "yeosu",
      label: "청년여수영농조합법인",
      en: "NEXT YEOSU AGRO",
      labelClass: "yeosu-name",
      href: "/story/yeosu",
      desc: "청년여수영농조합법인과 함께한 영상과 소식입니다.",
      live: { board: "story", category: "yeosu", mode: "merge" },
      youtube: YEOSU_RE.source,
      items: latest.filter((v) => YEOSU_RE.test(v.title)).slice(0, CANDIDATES).map(ytItem),
    },
    {
      key: "farmers",
      label: "Farm & Farmers",
      href: "/story/farmers",
      desc: "농가와 함께 찍은 영상입니다.",
      items: videos.farmers.slice(0, CANDIDATES).map((v) => ({
        id: `yt:${v.youtube}`,
        kind: "video",
        title: v.title,
        date: "",
        yt: v.youtube,
        ratio: "wide",
      })),
    },
  ];
}
