export const toActiveStatement = ({ actorId, isActive }: { actorId: string; isActive: boolean }) =>
  `update public.employees set active = ${isActive} where id = '${actorId}'`;
