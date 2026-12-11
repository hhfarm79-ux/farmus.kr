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
