-- 打卡的业务护栏与宽限卡落点：
-- 1) 同一学员同一天只能有一条打卡记录（并发下的幂等由唯一索引兜底，而非先查后插）；
-- 2) 删除学习计划时打卡记录必须保留（只把引用置空）；
-- 3) 宽限卡覆盖的具体日期落到 grace_date，保证重复计算 streak 时结果稳定（不被重复消耗）。
CREATE UNIQUE INDEX uq_study_checkins_user_date ON study_checkins (user_id, checkin_date);

ALTER TABLE study_checkins DROP CONSTRAINT study_checkins_plan_id_fkey;
ALTER TABLE study_checkins
  ADD CONSTRAINT study_checkins_plan_id_fkey
  FOREIGN KEY (plan_id) REFERENCES study_plans(id) ON DELETE SET NULL;

ALTER TABLE study_plans ADD COLUMN grace_date date;
