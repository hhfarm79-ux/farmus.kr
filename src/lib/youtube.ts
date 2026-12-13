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
