const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 주소·입력으로 받은 ID가 DB의 uuid 칸에 넣을 수 있는 형식인지 본다. 대상이 실제로 있는지는 보지 않는다. */
export const isUuid = (value: unknown): value is string => typeof value === 'string' && UUID.test(value);
