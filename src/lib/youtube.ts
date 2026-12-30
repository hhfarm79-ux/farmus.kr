export interface LatestVideo {
  id: string;
  title: string;
  published: string;
  short?: boolean;
}

/** 쇼츠는 1칸, 가로(16:9) 영상은 쇼츠 3칸 넓이를 차지합니다. */
export const isWide = (video: LatestVideo) => video.short === false;
const span = (video: LatestVideo) => (isWide(video) ? 3 : 1);

/**
 * 최신 순서대로 담되, 한 줄(slots칸)을 넘치지 않게 채웁니다.
 * 남은 칸에 들어가지 않는 가로 영상은 건너뛰고 다음 쇼츠로 빈칸을 메웁니다.
 */
export function fillSlots(videos: LatestVideo[], slots: number) {
  const picked: LatestVideo[] = [];
  let left = slots;
  for (const video of videos) {
    if (left <= 0) break;
    if (span(video) > left) continue;
    picked.push(video);
    left -= span(video);
  }
  return picked;
}

/**
 * 여러 줄로 채웁니다. 줄마다 fillSlots 와 같은 규칙으로 채우고,
 * 그 줄에 들어가지 않아 건너뛴 가로 영상은 다음 줄 맨 앞 후보로 넘깁니다.
 */
export function fillRows(videos: LatestVideo[], slots: number, rows: number) {
  const picked: LatestVideo[] = [];
  let rest = [...videos];
  for (let row = 0; row < rows && rest.length; row++) {
    const line = fillSlots(rest, slots);
    picked.push(...line);
    rest = rest.filter((video) => !line.includes(video));
  }
  return picked;
}

/**
 * 마지막 안전장치(화면 쪽): 영상이 5개 이상인데 전부 가로로 오면 구분이 고장 난 목록입니다.
 * 이 채널은 대부분 쇼츠이므로 쇼츠로 보여 줍니다. (서버의 guardShorts 와 같은 규칙)
 */
export function fixShorts(videos: LatestVideo[]) {
  if (videos.length < 5 || videos.some((v) => v.short !== false)) return videos;
  return videos.map((v) => ({ ...v, short: true }));
}

/** 최신 영상 목록. 휴대폰 브라우저에 남은 옛 목록을 쓰지 않도록 매번 서버에 확인합니다. */
export async function loadLatest(): Promise<LatestVideo[] | null> {
  try {
    const res = await fetch("/api/youtube", { cache: "no-cache" });
    if (!res.ok) return null;
    const videos = await res.json();
    return Array.isArray(videos) && videos.length ? fixShorts(videos) : null;
  } catch {
    return null;
  }
}

/** 화면에 그려진 카드와 새 목록이 같은지 (영상 순서와 쇼츠/가로 모두) */
export const cardKey = (videos: LatestVideo[]) => videos.map((v) => `${v.id}:${isWide(v) ? "w" : "s"}`).join(",");

/**
 * 한 줄에 보일 순서 번호. 앞에서부터 채우고, 남은 칸보다 넓은 것은 건너뜁니다.
 * 고정한 것(pinned)은 칸이 넘쳐도 반드시 보입니다.
 */
export function fitLine(items: { ratio: string; pinned?: boolean }[], slots: number) {
  const shown: number[] = [];
  let left = slots;
  items.forEach((item, i) => {
    const need = item.ratio === "wide" ? 3 : item.ratio === "square" ? 2 : 1;
    if (!item.pinned && need > left) return;
    shown.push(i);
    left -= need;
  });
  return shown;
}
