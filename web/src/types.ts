export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T | null;
  errors: string[] | null;
}

export interface PagedResponse<T> {
  content: T[];
  pageNumber: number;
  pageSize: number;
  totalElements: number;
  totalPages: number;
  first: boolean;
  last: boolean;
}

export interface CursorPageResponse<T> {
  content: T[];
  nextCursor: string | null;
  hasMore: boolean;
  pageSize: number;
}

export type IntervalType = "MILEAGE" | "DATE" | "BOTH";

export type MaintenanceCategory =
  | "ENGINE"
  | "BRAKES"
  | "TIRES"
  | "CHAIN"
  | "ELECTRICAL"
  | "COOLING"
  | "GENERAL"
  | "REGULATORY";

export type Platform = "IOS" | "ANDROID";
export type DashboardStatus = "OVERDUE" | "DUE_SOON" | "UPCOMING";
export type UnitPreference = "km" | "mi";

export interface UserProfile {
  email: string;
  displayName: string;
  unitPreference: UnitPreference;
  reminderDigestTime: string;
  reminderThresholdDays: number;
  reminderThresholdPercent: number;
  /** Missing until the first automatic backup. */
  lastBackupAt?: string;
  lastBackupBytes?: number;
}

export interface SyncProfileRequest {
  displayName?: string;
  email?: string;
  unitPreference?: UnitPreference;
}

export interface UpdateNotificationSettingsRequest {
  reminderThresholdDays: number;
  reminderThresholdPercent: number;
}

export interface Motorcycle {
  id: string;
  name: string;
  make: string;
  model: string;
  year: number;
  licensePlate: string | null;
  vin: string | null;
  notes: string | null;
  initialMileage: number;
  currentMileage: number;
  isActive: boolean;
  imageUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MotorcycleDetail extends Motorcycle {
  schedules: Schedule[];
  recentServiceLogs: ServiceLog[];
  totalSchedules: number;
  overdueCount: number;
  dueSoonCount: number;
  upcomingCount: number;
}

export interface CreateMotorcycleRequest {
  name: string;
  make: string;
  model: string;
  year?: number;
  licensePlate?: string;
  vin?: string;
  notes?: string;
  currentMileage: number;
  templateIds?: string[];
}

export interface UpdateMotorcycleRequest {
  name: string;
  make?: string;
  model?: string;
  year?: number;
  licensePlate?: string;
  vin?: string;
  notes?: string;
  currentMileage?: number;
  isActive?: boolean;
}

export interface UpdateMileageRequest {
  mileage: number;
}

export interface Schedule {
  id: string;
  motorcycleId: string;
  templateId: string;
  templateName: string;
  intervalType: IntervalType;
  intervalMileage: number | null;
  intervalDays: number | null;
  /** Missing when it was never recorded. */
  lastServiceMileage: number | null;
  lastServiceDate: string | null;
  /** Where the task counts from while it has no services. */
  startMileage?: number | null;
  startDate?: string | null;
  nextDueMileage: number | null;
  nextDueDate: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateScheduleRequest {
  templateId: string;
  intervalType: IntervalType;
  intervalMileage?: number;
  intervalDays?: number;
}

export interface UpdateScheduleRequest {
  intervalType?: IntervalType;
  intervalMileage?: number;
  intervalDays?: number;
  isActive?: boolean;
}

/** An odometer value entered by itself. Services carry their own. */
export interface OdometerReading {
  id: string;
  motorcycleId: string;
  mileage: number;
  dateRead: string;
  source: "STANDALONE" | "STARTING" | "IMPORTED";
  createdAt: string;
  updatedAt: string;
}

export interface ServiceLog {
  id: string;
  /** Missing only on one added by a server from before visits. */
  visitId?: string | null;
  scheduleId: string;
  motorcycleId: string;
  templateId: string;
  templateName: string;
  mileageAtService: number;
  dateOfService: string;
  cost: number | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FuelFill {
  id: string;
  motorcycleId: string;
  mileage: number;
  dateFilled: string;
  litres: number;
  paid: number | null;
  fullTank: boolean;
  /** A fill-up before this one was not logged. */
  missedBefore: boolean;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SaveFuelRequest {
  mileage: number;
  dateFilled: string;
  litres: number;
  paid?: number;
  fullTank: boolean;
  missedBefore: boolean;
  notes?: string;
}

/** Work that is not on the schedule. */
export interface OtherItem {
  name: string;
  cost: number | null;
  notes: string | null;
}

/** Everything done to a bike at one time. Its services are the logs with its ID. */
export interface ServiceVisit {
  id: string;
  motorcycleId: string;
  dateOfService: string;
  mileage: number;
  /** Missing when it is just the sum of the costs. */
  total: number | null;
  notes: string | null;
  otherItems: OtherItem[];
  createdAt: string;
  updatedAt: string;
}

/** The whole visit: a service of it that is not listed is deleted. */
export interface SaveVisitRequest {
  dateOfService: string;
  mileage: number;
  total?: number;
  notes?: string;
  services: { id: string; scheduleId: string; cost?: number; notes?: string }[];
  otherItems: { name: string; cost?: number; notes?: string }[];
}

/** Every entry of every bike, also of removed ones. */
export interface History {
  removedBikes: Motorcycle[];
  serviceLogs: ServiceLog[];
  readings: OdometerReading[];
  fuel: FuelFill[];
  visits: ServiceVisit[];
}

export interface MaintenanceTemplate {
  id: string;
  name: string;
  category: MaintenanceCategory;
  description: string;
  icon: string;
  defaultIntervalMileage: number | null;
  defaultIntervalDays: number | null;
  isSpecial: boolean;
  isSystem: boolean;
}

export interface CreateTemplateRequest {
  name: string;
  category: MaintenanceCategory;
  description?: string;
  icon?: string;
  defaultIntervalMileage?: number;
  defaultIntervalDays?: number;
}

export interface DashboardResponse {
  totalBikes: number;
  totalActiveSchedules: number;
  overdue: DashboardItem[];
  dueSoon: DashboardItem[];
  upcoming: DashboardItem[];
}

export interface DashboardItem {
  scheduleId: string;
  motorcycleId: string;
  motorcycleName: string;
  templateId: string;
  templateName: string;
  categoryName: string;
  intervalMileage: number | null;
  intervalDays: number | null;
  nextDueMileage: number | null;
  nextDueDate: string | null;
  currentMileage: number;
  currentDate: string;
  status: DashboardStatus;
  milesRemaining: number | null;
  daysRemaining: number | null;
}

export interface RegisterDeviceTokenRequest {
  token: string;
  platform: Platform;
}
