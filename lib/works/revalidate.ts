import { revalidatePath } from 'next/cache';

/** 작품 표지·등급·공개 여부가 바뀌면 다시 그려야 하는 화면. 실패해도 이미 저장한 변경은 되돌리지 않는다. */
export function revalidateWorkSurfaces(workId: string): void {
  const paths: [string, 'layout' | 'page'][] = [
    ['/studio', 'page'], ['/studio/trash', 'page'], [`/studio/${workId}`, 'layout'], [`/works/${workId}`, 'layout'],
    ['/', 'page'], ['/series/free', 'page'], ['/series/paid', 'page'], ['/ranking', 'page'], ['/library', 'layout'],
  ];
  for (const [path, type] of paths) {
    try {
      revalidatePath(path, type);
    } catch {
      // 저장은 이미 끝났다.
    }
  }
}
