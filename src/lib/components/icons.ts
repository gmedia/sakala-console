/**
 * One icon per concept, the same everywhere (docs/UI_GUIDELINES.md, "Ikon"). Import the concept,
 * not the Phosphor name, so a resource never gets two icons and an icon never means two things.
 * Named re-exports keep tree shaking: a page bundles only the icons it imports.
 */
export { default as ProjectIcon } from 'phosphor-svelte/lib/SquaresFour';
export { default as DatabaseIcon } from 'phosphor-svelte/lib/Database';
export { default as BucketIcon } from 'phosphor-svelte/lib/Archive';
export { default as ValkeyIcon } from 'phosphor-svelte/lib/Memory';
export { default as DomainIcon } from 'phosphor-svelte/lib/Globe';
export { default as DeployIcon } from 'phosphor-svelte/lib/ArrowsClockwise';
/** Reading the page's data again ("Muat ulang"): one arrow, so it never reads as a deploy. */
export { default as ReloadIcon } from 'phosphor-svelte/lib/ArrowClockwise';
/** Replacing a password or secret key; deploy keeps the circular arrows to itself. */
export { default as RotateCredentialIcon } from 'phosphor-svelte/lib/Key';
export { default as WorkerIcon } from 'phosphor-svelte/lib/Cpu';
export { default as ScheduleIcon } from 'phosphor-svelte/lib/CalendarBlank';
/** Starting something by hand: a schedule's Jalankan sekarang, and Aktifkan lagi after a pause. */
export { default as RunIcon } from 'phosphor-svelte/lib/Play';
export { default as PauseIcon } from 'phosphor-svelte/lib/Pause';
/** Something that happens by itself later: the push that waits for its turn. */
export { default as WaitingIcon } from 'phosphor-svelte/lib/HourglassMedium';
export { default as ErrorIcon } from 'phosphor-svelte/lib/WarningCircle';
export { default as SuccessIcon } from 'phosphor-svelte/lib/CheckCircle';
/** A suggestion: next steps and "Saran untuk Laravel". */
export { default as SuggestionIcon } from 'phosphor-svelte/lib/Lightbulb';
/** Guides and documentation: the sidebar's Panduan and every panel's Bantuan. */
export { default as GuideIcon } from 'phosphor-svelte/lib/BookOpenText';
/** Reports of abuse and the appeals against a suspension: the admin queue. */
export { default as AbuseReportIcon } from 'phosphor-svelte/lib/Flag';
/** What a workspace uses, now against its limits and per day: the Pemakaian page. */
export { default as UsageIcon } from 'phosphor-svelte/lib/ChartBar';
export { default as SettingsIcon } from 'phosphor-svelte/lib/GearSix';
/** Opens a small inline editor next to a value, such as a name or a size. */
export { default as EditIcon } from 'phosphor-svelte/lib/PencilSimple';
/** Campus email verification (ADR-025): the admin menu entry for claims and institution domains. */
export { default as CampusIcon } from 'phosphor-svelte/lib/GraduationCap';
/** Classes of Sakala Learn (ADR-026): the Kelas menu and a participant's class seat. */
export { default as ClassroomIcon } from 'phosphor-svelte/lib/ChalkboardTeacher';
/** Move an item one place up or down a list it orders (the assignments of a class). */
export { default as MoveUpIcon } from 'phosphor-svelte/lib/ArrowUp';
export { default as MoveDownIcon } from 'phosphor-svelte/lib/ArrowDown';
/** One commit chosen to deploy, instead of the branch head: "Pilih commit", "Deploy commit ini". */
export { default as CommitIcon } from 'phosphor-svelte/lib/GitCommit';
