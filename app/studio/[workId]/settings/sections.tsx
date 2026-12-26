import type { ReactNode } from 'react';
import { SerialStatusField } from '@/components/studio/serial-status-field';
import { WorkTagsField } from '@/components/studio/work-tags-field';
import { WorkCommentSetting } from '@/components/studio/work-comment-setting';
import { WorkCoverSetting } from '@/components/studio/work-cover-setting';
import { WorkAgeRatingSetting } from '@/components/studio/work-age-rating-setting';
import { WorkDeleteSetting } from '@/components/studio/work-delete-setting';
import {
  updateWorkSerialStatusAction,
  type SerialStatus,
} from '@/app/studio/[workId]/settings/actions';

export interface StudioSettingsSectionContext {
  workId: string;
  serialStatus: SerialStatus;
  tags: string[];
  commentsEnabled?: boolean;
  title: string;
  genre: string | null;
  penName: string | null;
  coverImageUrl: string | null;
  coverRemovedReason: string | null;
  ageRating: string | null;
}

export interface StudioSettingsSection {
  key: string;
  render: (context: StudioSettingsSectionContext) => ReactNode;
}

// 섹션 순서: 표지 → 연령 등급 → 연재 상태 → 태그 → 댓글 허용 → 작품 삭제
// - 21-02: 연재 상태 (SerialStatusField)
// - Phase 27: 태그 섹션 컴포넌트를 이 배열에 한 줄로 추가
// - Phase 29 (29-07): 댓글 허용 (WorkCommentSetting)
export const SETTINGS_SECTIONS: ReadonlyArray<StudioSettingsSection> = [
  {
    key: 'work-cover',
    render: ({ workId, title, genre, penName, coverImageUrl, coverRemovedReason }) => (
      <WorkCoverSetting workId={workId} title={title} genre={genre} authorName={penName}
        coverImageUrl={coverImageUrl} removedReason={coverRemovedReason} />
    ),
  },
  {
    key: 'work-age-rating',
    render: ({ workId, ageRating }) => <WorkAgeRatingSetting workId={workId} initialRating={ageRating} />,
  },
  {
    key: 'serial-status',
    render: ({ workId, serialStatus }) => (
      <SerialStatusField
        workId={workId}
        initialStatus={serialStatus}
        saveAction={updateWorkSerialStatusAction}
      />
    ),
  },
  {
    key: 'work-tags',
    render: ({ workId, tags }) => <WorkTagsField workId={workId} initialTags={tags} />,
  },
  {
    key: 'work-comments',
    render: ({ workId, commentsEnabled }) => (
      <WorkCommentSetting workId={workId} initialEnabled={commentsEnabled !== false} />
    ),
  },
  {
    key: 'work-delete',
    render: ({ workId, title }) => <WorkDeleteSetting workId={workId} title={title} />,
  },
];

