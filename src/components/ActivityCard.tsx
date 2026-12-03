import type { Activity } from '../lib/analytics'
import { RunCard } from './RunCard'
import { WorkoutCard } from './WorkoutCard'

/** Ein Eintrag im Verlauf: Krafttraining oder Lauf */
export function ActivityCard({ activity }: { activity: Activity }) {
  return activity.type === 'workout' ? <WorkoutCard summary={activity.workout} /> : <RunCard summary={activity.run} />
}
