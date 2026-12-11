import { useEffect } from 'react'
import { useRoute } from './app/router'
import { useSettings } from './db/hooks'
import { BottomNav } from './components/BottomNav'
import { ConfirmHost } from './components/ConfirmHost'
import { ShareHost } from './components/ShareHost'
import { RoutineFormScreen } from './screens/RoutineFormScreen'
import { HerbariumScreen } from './screens/HerbariumScreen'
import { CelebrationWatcher } from './components/Celebration'
import { ExcuseHost } from './components/ExcuseHost'
import { ReminderHost } from './components/ReminderHost'
import { AbsenceHost } from './components/AbsenceHost'
import { SwipePager } from './components/SwipePager'
import { Toaster } from './components/Toaster'
import { RestTimer } from './components/RestTimer'
import { TodoSheetHost } from './components/TodoSheetHost'
import { UpdateToast } from './components/UpdateToast'
import { GardenScreen } from './screens/GardenScreen'
import { HabitDetailScreen } from './screens/HabitDetailScreen'
import { HabitFormScreen } from './screens/HabitFormScreen'
import { ReviewScreen } from './screens/ReviewScreen'
import { HabitsScreen } from './screens/HabitsScreen'
import { SettingsScreen } from './screens/SettingsScreen'
import { TodayScreen } from './screens/TodayScreen'
import { TodosScreen } from './screens/TodosScreen'
import { AchievementsScreen } from './screens/AchievementsScreen'
import { AchievementWatcher } from './app/achievements'
import { GoalsScreen } from './screens/GoalsScreen'
import { BigGoalScreen } from './screens/BigGoalScreen'
import { BigGoalFormScreen } from './screens/BigGoalFormScreen'
import { TrainingScreen } from './screens/TrainingScreen'
import { ExerciseScreen } from './screens/ExerciseScreen'
import { BodyWeightScreen } from './screens/BodyWeightScreen'

export default function App() {
  const { density } = useSettings()
  useEffect(() => {
    document.documentElement.dataset.density = density
  }, [density])
  const route = useRoute()

  let screen
  switch (route.name) {
    case 'today':
      screen = <TodayScreen />
      break
    case 'todos':
      screen = <TodosScreen />
      break
    case 'garden':
      screen = <GardenScreen />
      break
    case 'settings':
      screen = <SettingsScreen />
      break
    case 'erfolge':
      screen = <AchievementsScreen />
      break
    case 'review':
      screen = <ReviewScreen week={route.week} />
      break
    case 'habits':
      screen = <HabitsScreen />
      break
    case 'habit':
      screen = <HabitDetailScreen key={route.id} id={route.id} />
      break
    case 'new':
      screen = <HabitFormScreen key={`new-${route.template ?? ''}`} template={route.template} />
      break
    case 'edit':
      screen = <HabitFormScreen key={route.id} id={route.id} />
      break
    case 'herbarium':
      screen = <HerbariumScreen />
      break
    case 'routine':
      screen = <RoutineFormScreen key={route.id ?? 'neu'} id={route.id} />
      break
    case 'ziele':
      screen = <GoalsScreen />
      break
    case 'ziel':
      screen = <BigGoalScreen key={route.id} id={route.id} />
      break
    case 'zielForm':
      screen = <BigGoalFormScreen key={route.id ?? 'neu'} id={route.id} />
      break
    case 'training':
      screen = <TrainingScreen />
      break
    case 'gewicht':
      screen = <BodyWeightScreen />
      break
    case 'uebung':
      screen = <ExerciseScreen key={route.id} id={route.id} />
      break
  }

  // Im Formular gibt es unten den Speichern-Knopf statt der Navigation
  const showNav = route.name !== 'new' && route.name !== 'edit' && route.name !== 'routine' && route.name !== 'zielForm'

  return (
    <div className="mx-auto min-h-dvh max-w-md">
      <SwipePager route={route}>{screen}</SwipePager>
      {showNav && <BottomNav route={route} />}
      <RestTimer />
      <Toaster />
      <UpdateToast />
      <ExcuseHost />
      <TodoSheetHost />
      <AbsenceHost />
      <ReminderHost />
      <AchievementWatcher />
      <ShareHost />
      <CelebrationWatcher />
      <ConfirmHost />
    </div>
  )
}
