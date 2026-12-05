/** 档案表单的枚举选项：与 `@cm/contracts` 的枚举值一一对应，不做前端自造值。 */
export const STUDY_LEVELS = ['bachelor', 'master', 'phd', 'language', 'exchange', 'other'] as const;
export type StudyLevelOption = (typeof STUDY_LEVELS)[number];

export const VISA_STATUSES = ['unknown', 'none', 'applying', 'applied', 'approved', 'rejected'] as const;
export type VisaStatusOption = (typeof VISA_STATUSES)[number];

export const ACCOMMODATION_STATUSES = ['unknown', 'none', 'secured'] as const;
export type AccommodationStatusOption = (typeof ACCOMMODATION_STATUSES)[number];
