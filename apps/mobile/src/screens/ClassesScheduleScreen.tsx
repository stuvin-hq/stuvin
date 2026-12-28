/**
 * Classes Schedule Screen for STUVIN Mobile App
 *
 * 7-day date selector, category filters, class cards with real-time spots,
 * 1-touch booking with credit deduction, and waitlist queue management.
 */

import { useState, useCallback, useRef, useEffect, useMemo } from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  FlatList,
  RefreshControl,
  ActivityIndicator,
  Alert,
  StyleSheet,
  useColorScheme,
} from "react-native";
import { mobileApiClient } from "../services/api";
import { type CustomerClassCatalogItem } from "@stuvin/api-client";
import { useCursorResource } from "../services/use-cursor-resource";
import {
  createOperationId,
  executeIdempotentMutation,
} from "../services/idempotency";
import { tenantService } from "../services/tenant";
import { authService } from "../services/auth";
import { StuvinIcon } from "../components/StuvinIcon";
import { type AppScreen, type RouteParams } from "../navigation/routes";
import { useLanguage } from "../i18n";

export interface ClassesScheduleScreenProps {
  initialCategory?: "PRIVATE_CLASS" | undefined;
  onNavigate: (screen: AppScreen, params?: RouteParams) => void;
  onBack?: () => void;
}

interface ClassItem {
  id: string;
  classSessionId: string;
  name: string;
  category: string;
  isPrivate: boolean;
  enableWaitlist: boolean;
  startsAt: string;
  endsAt: string;
  durationMinutes: number;
  teacherName: string;
  roomName: string;
  capacity: number | null;
  bookedCount: number;
  availableSpots: number | null;
  isFull: boolean;
  bookedByMe: boolean;
  description: string | null;
  price: number | null;
  currency: string;
  timezone: string;
}
const occurrenceKey = (item: CustomerClassCatalogItem) => item.classSessionId;
function studioDay(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: string) =>
    parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function formatDisciplineLabel(raw: string): string {
  return raw
    .trim()
    .replace(/[_-]+/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function ClassesScheduleScreen({
  initialCategory,
  onNavigate,
  onBack,
}: ClassesScheduleScreenProps) {
  const isDarkMode = useColorScheme() === "dark";
  const { l, dateLocale } = useLanguage();
  const activeTenant = tenantService.getActiveTenant();

  // "ALL" shows all upcoming classes (Web /customer/classes parity); tapping a date filters to that day
  const [selectedDateIso, setSelectedDateIso] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedCategory, setSelectedCategory] = useState<string>(
    initialCategory || "ALL",
  );
  const [bookingIdInProgress, setBookingIdInProgress] = useState<string | null>(
    null,
  );
  const {
    items: catalog,
    loading,
    error: loadError,
    nextCursor,
    refresh: loadClasses,
    loadMore,
    scope,
  } = useCursorResource<CustomerClassCatalogItem>(
    useCallback(async (cursor, signal) => {
      const response = await mobileApiClient.portal.classes({
        ...(cursor ? { cursor } : {}),
        signal,
      });
      return { items: response.classes, nextCursor: response.nextCursor };
    }, []),
    "",
    occurrenceKey,
  );
  const bookingLock = useRef(false),
    attempts = useRef(new Map<string, string>()),
    bookingController = useRef<AbortController | null>(null);
  useEffect(() => {
    bookingLock.current = false;
    attempts.current.clear();
    setBookingIdInProgress(null);
    return () => {
      bookingController.current?.abort();
    };
  }, [scope]);
  const classesList: ClassItem[] = catalog.map((c) => ({
    id: c.id,
    classSessionId: c.classSessionId,
    name: c.name,
    category: c.discipline.toUpperCase(),
    isPrivate: c.isPrivate || c.classType === "PRIVATE_CLASS",
    enableWaitlist: c.enableWaitlist,
    startsAt: c.startAt,
    endsAt: c.endAt,
    durationMinutes: Math.round(
      (new Date(c.endAt).getTime() - new Date(c.startAt).getTime()) / 60000,
    ),
    teacherName: c.teacher?.fullName ?? l("Chưa phân công", "Unassigned"),
    roomName: c.locationProvidedAfterBooking
      ? l("Studio sẽ gửi riêng địa điểm", "Location shared after booking")
      : (c.room?.name ?? c.location?.name ?? l("Chưa có thông tin địa điểm", "Location TBD")),
    capacity: c.maxCapacity,
    bookedCount: c.bookedCount,
    availableSpots: c.availableSpots,
    isFull: c.isWaitlist,
    bookedByMe: c.bookedByMe,
    description: c.description,
    price: c.price,
    currency: c.currency,
    timezone: c.timezone,
  }));
  const catalogTimezone = catalog[0]?.timezone;

  // 14-day studio-timezone calendar strip with per-day class availability indicators
  const today = catalogTimezone
    ? studioDay(new Date(), catalogTimezone)
    : new Date().toLocaleDateString("en-CA");
  const classDaysSet = useMemo(
    () => new Set(classesList.map((c) => studioDay(new Date(c.startsAt), c.timezone))),
    [classesList],
  );
  const dateStrip = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(`${today}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    const isoDate = d.toISOString().slice(0, 10);
    return {
      isoDate,
      dayName:
        i === 0
          ? l("Hôm nay", "Today")
          : i === 1
            ? l("Ngày mai", "Tomorrow")
            : d.toLocaleDateString(dateLocale, {
                weekday: "short",
                timeZone: "UTC",
              }),
      dateNum: d.getUTCDate(),
      monthNum: d.getUTCMonth() + 1,
      hasClasses: classDaysSet.has(isoDate),
    };
  });

  async function handleBookClass(item: ClassItem) {
    if (
      bookingLock.current ||
      item.bookedByMe ||
      (item.isFull && !item.enableWaitlist)
    )
      return;
    bookingLock.current = true;
    setBookingIdInProgress(item.classSessionId);
    const intent = `${scope}:${item.classSessionId}`;
    const opId =
      attempts.current.get(intent) ?? createOperationId("schedule_book");
    attempts.current.set(intent, opId);
    const controller = new AbortController(),
      generation = authService.getActiveGeneration(),
      tenantId = authService.getActiveTenantId();
    bookingController.current = controller;
    try {
      const res = await executeIdempotentMutation(opId, (key) => {
        if (
          controller.signal.aborted ||
          generation !== authService.getActiveGeneration() ||
          tenantId !== authService.getActiveTenantId()
        )
          throw new Error(l("Yêu cầu đặt lớp đã bị hủy do thay đổi studio.", "Booking cancelled because the active studio changed."));
        return mobileApiClient.portal.bookClass(item.id, {
          ...(item.classSessionId
            ? { classSessionId: item.classSessionId }
            : {}),
          idempotencyKey: key,
          paymentMode: item.price === 0 ? "DROP_IN" : "CREDIT",
          signal: controller.signal,
        });
      });
      if (controller.signal.aborted) return;
      if (res?.success === true) {
        attempts.current.delete(intent);
        Alert.alert(
          res.isWaitlist ? l("Đã vào danh sách chờ", "Joined waitlist") : l("Đặt chỗ thành công", "Booking confirmed"),
          res.message || l(`Đã ghi nhận đặt chỗ lớp ${item.name}.`, `Your spot for ${item.name} is recorded.`),
          [
            {
              text: l("Xem Lịch Của Tôi", "View My Bookings"),
              onPress: () => onNavigate("CustomerBookings"),
            },
            { text: l("Tiếp Tục Đặt Lớp", "Keep Browsing"), style: "cancel" },
          ],
        );
        void loadClasses();
      } else {
        Alert.alert(
          l("Không thể đặt chỗ", "Could not book class"),
          res?.message || l("Vui lòng kiểm tra lại số buổi còn lại.", "Please check your remaining credits."),
        );
      }
    } catch (error) {
      if (!controller.signal.aborted)
        Alert.alert(
          l("Không thể đặt chỗ", "Could not book class"),
          error instanceof Error
            ? error.message
            : l("Vui lòng thử lại hoặc liên hệ studio.", "Please try again or contact the studio."),
        );
    } finally {
      if (!controller.signal.aborted) {
        bookingLock.current = false;
        setBookingIdInProgress(null);
      }
    }
  }

  // Dynamically build category pills from actual studio classes (never hardcode Pilates/Yoga)
  const categories = useMemo(() => {
    const pills: Array<{ id: string; label: string }> = [
      { id: "ALL", label: l("Tất cả", "All") },
    ];
    const seen = new Set<string>(["ALL", "PRIVATE_CLASS"]);
    for (const c of classesList) {
      if (!c.isPrivate && c.category && !seen.has(c.category)) {
        seen.add(c.category);
        pills.push({ id: c.category, label: formatDisciplineLabel(c.category) });
      }
    }
    if (classesList.some((c) => c.isPrivate) || selectedCategory === "PRIVATE_CLASS") {
      pills.push({
        id: "PRIVATE_CLASS",
        label: l("Lớp riêng tư của tôi", "Private classes"),
      });
    }
    return pills;
  }, [classesList, l, selectedCategory]);

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const filteredClasses = classesList.filter((c) => {
    if (
      selectedDateIso !== "ALL" &&
      studioDay(new Date(c.startsAt), c.timezone) !== selectedDateIso
    ) {
      return false;
    }
    if (selectedCategory === "PRIVATE_CLASS" && !c.isPrivate) return false;
    if (
      selectedCategory !== "ALL" &&
      selectedCategory !== "PRIVATE_CLASS" &&
      (c.category !== selectedCategory || c.isPrivate)
    ) {
      return false;
    }
    if (normalizedSearch) {
      const hay = `${c.name} ${c.teacherName} ${c.roomName} ${c.category}`.toLowerCase();
      if (!hay.includes(normalizedSearch)) return false;
    }
    return true;
  });
  const hasActiveFilter =
    selectedDateIso !== "ALL" || selectedCategory !== "ALL" || normalizedSearch.length > 0;

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: isDarkMode ? "#0f172a" : "#f8fafc" },
      ]}
    >
      {/* Top Header */}
      <View
        style={[
          styles.header,
          {
            backgroundColor: isDarkMode ? "#1e293b" : "#ffffff",
            borderBottomColor: isDarkMode ? "#334155" : "#e2e8f0",
          },
        ]}
      >
        <View style={styles.headerRow}>
          {onBack && (
            <Pressable
              onPress={onBack}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={l("Quay lại", "Back")}
              style={[
                styles.backBtn,
                {
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  borderWidth: 1,
                  borderColor: isDarkMode ? "#334155" : "#e2e8f0",
                  backgroundColor: isDarkMode ? "#0f172a" : "#f8fafc",
                  alignItems: "center",
                  justifyContent: "center",
                },
              ]}
            >
              <Text style={[styles.backText, { color: isDarkMode ? "#f8fafc" : "#0f172a", fontSize: 22 }]}>‹</Text>
            </Pressable>
          )}
          <View style={{ flex: 1 }}>
            <Text
              style={[
                styles.headerTitle,
                { color: isDarkMode ? "#f8fafc" : "#0f172a" },
              ]}
            >
              {l("Thời Khóa Biểu Lớp Học", "Class Schedule")}
            </Text>
            <Text
              style={[
                styles.headerSub,
                { color: isDarkMode ? "#94a3b8" : "#64748b" },
              ]}
            >
              {activeTenant?.name || l("Chưa chọn studio", "No studio selected")}
            </Text>
          </View>

          <Pressable
            onPress={() => onNavigate("CustomerBookings")}
            style={styles.bookPtBtn}
            accessibilityRole="button"
            accessibilityLabel={l("Lịch đặt của tôi", "My bookings")}
          >
            <Text style={styles.bookPtText}>{l("Lịch của tôi", "My bookings")}</Text>
          </Pressable>
        </View>

        {/* Search Input (Web /customer/classes parity) */}
        <View
          style={[
            styles.searchBar,
            {
              backgroundColor: isDarkMode ? "#0f172a" : "#f1f5f9",
              borderColor: isDarkMode ? "#334155" : "#e2e8f0",
            },
          ]}
        >
          <StuvinIcon name="MagnifyingGlass" size={15} color={isDarkMode ? "#94a3b8" : "#64748b"} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder={l("Tìm lớp học, huấn luyện viên...", "Search classes, instructors...")}
            placeholderTextColor={isDarkMode ? "#64748b" : "#94a3b8"}
            style={[styles.searchInput, { color: isDarkMode ? "#f8fafc" : "#0f172a" }]}
          />
          {searchQuery.length > 0 && (
            <Pressable onPress={() => setSearchQuery("")} hitSlop={8}>
              <StuvinIcon name="X" size={14} color={isDarkMode ? "#94a3b8" : "#64748b"} />
            </Pressable>
          )}
        </View>

        {/* 14-Day Date Selector Strip with "All dates" chip */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.dateStrip}
        >
          <Pressable
            key="ALL"
            onPress={() => setSelectedDateIso("ALL")}
            style={[
              styles.dateChip,
              selectedDateIso === "ALL" && styles.dateChipActive,
              {
                backgroundColor:
                  selectedDateIso === "ALL"
                    ? "#4f46e5"
                    : isDarkMode
                      ? "#0f172a"
                      : "#f1f5f9",
                borderColor:
                  selectedDateIso === "ALL"
                    ? "#4f46e5"
                    : isDarkMode
                      ? "#334155"
                      : "#cbd5e1",
              },
            ]}
          >
            <Text
              style={[
                styles.dateDayName,
                {
                  color:
                    selectedDateIso === "ALL"
                      ? "#e0e7ff"
                      : isDarkMode
                        ? "#94a3b8"
                        : "#64748b",
                },
              ]}
            >
              {l("Tất cả", "All")}
            </Text>
            <Text
              style={[
                styles.dateNum,
                {
                  fontSize: 13,
                  color:
                    selectedDateIso === "ALL"
                      ? "#ffffff"
                      : isDarkMode
                        ? "#f8fafc"
                        : "#0f172a",
                },
              ]}
            >
              {l("Lịch", "Dates")}
            </Text>
          </Pressable>

          {dateStrip.map((item) => {
            const isSelected = selectedDateIso === item.isoDate;
            return (
              <Pressable
                key={item.isoDate}
                onPress={() => setSelectedDateIso(item.isoDate)}
                style={[
                  styles.dateChip,
                  isSelected && styles.dateChipActive,
                  {
                    backgroundColor: isSelected
                      ? "#4f46e5"
                      : isDarkMode
                        ? "#0f172a"
                        : "#f1f5f9",
                    borderColor: isSelected
                      ? "#4f46e5"
                      : isDarkMode
                        ? "#334155"
                        : "#cbd5e1",
                  },
                ]}
              >
                <Text
                  style={[
                    styles.dateDayName,
                    {
                      color: isSelected
                        ? "#e0e7ff"
                        : isDarkMode
                          ? "#94a3b8"
                          : "#64748b",
                    },
                  ]}
                >
                  {item.dayName}
                </Text>
                <Text
                  style={[
                    styles.dateNum,
                    {
                      color: isSelected
                        ? "#ffffff"
                        : isDarkMode
                          ? "#f8fafc"
                          : "#0f172a",
                    },
                  ]}
                >
                  {item.dateNum}
                </Text>
                {item.hasClasses && (
                  <View
                    style={{
                      width: 5,
                      height: 5,
                      borderRadius: 2.5,
                      marginTop: 2,
                      backgroundColor: isSelected ? "#ffffff" : "#4f46e5",
                    }}
                  />
                )}
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Dynamic Category Pills (shown only when studio has multiple disciplines or private classes) */}
        {categories.length > 1 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.categoriesRow}
          >
            {categories.map((cat) => {
              const isSel = selectedCategory === cat.id;
              return (
                <Pressable
                  key={cat.id}
                  onPress={() => setSelectedCategory(cat.id)}
                  style={[
                    styles.categoryPill,
                    isSel && styles.categoryPillActive,
                    {
                      borderColor: isSel
                        ? "#4f46e5"
                        : isDarkMode
                          ? "#334155"
                          : "#cbd5e1",
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.categoryText,
                      isSel && styles.categoryTextActive,
                      {
                        color: isSel
                          ? "#4f46e5"
                          : isDarkMode
                            ? "#cbd5e1"
                            : "#475569",
                      },
                    ]}
                  >
                    {cat.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
      </View>

      {/* Class Schedule Cards List */}
      <FlatList
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={loading && classesList.length === 0}
            onRefresh={loadClasses}
          />
        }
        data={filteredClasses}
        keyExtractor={(item) => item.classSessionId}
        ListHeaderComponent={
          loadError ? (
            <Text accessibilityRole="alert" style={styles.errorText}>
              {loadError}
            </Text>
          ) : null
        }
        ListFooterComponent={
          nextCursor || loadError ? (
            <Pressable
              disabled={loading}
              onPress={nextCursor ? loadMore : loadClasses}
            >
              <Text style={styles.emptyTitle}>
                {loading
                  ? l("Đang tải…", "Loading…")
                  : loadError
                    ? l("Thử lại", "Retry")
                    : l("Xem thêm lớp", "Load more classes")}
              </Text>
            </Pressable>
          ) : null
        }
        renderItem={({ item }) => {
          const isBookingThis =
            bookingIdInProgress === (item.classSessionId || item.id);
          const privateCapacityMissing =
            item.isPrivate && (!item.capacity || item.capacity < 1);
          return (
            <View
              key={item.classSessionId || item.id}
              style={[
                styles.classCard,
                {
                  backgroundColor: isDarkMode ? "#1e293b" : "#ffffff",
                  borderColor: isDarkMode ? "#334155" : "#e2e8f0",
                },
              ]}
            >
              <View style={styles.classCardHeader}>
                {/* Time Column */}
                <View style={styles.timeCol}>
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    style={[
                      styles.startTime,
                      { color: isDarkMode ? "#f8fafc" : "#0f172a" },
                    ]}
                  >
                    {new Date(item.startsAt).toLocaleTimeString(dateLocale, {
                      hour: "2-digit",
                      minute: "2-digit",
                      timeZone: item.timezone,
                    })}
                  </Text>
                  <Text
                    style={[
                      styles.durationText,
                      { color: isDarkMode ? "#a5b4fc" : "#4f46e5", fontWeight: "600" },
                    ]}
                  >
                    {new Date(item.startsAt).toLocaleDateString(dateLocale, {
                      day: "2-digit",
                      month: "2-digit",
                      timeZone: item.timezone,
                    })}
                  </Text>
                  <Text
                    style={[
                      styles.durationText,
                      { color: isDarkMode ? "#94a3b8" : "#64748b" },
                    ]}
                  >
                    {item.durationMinutes} {l("phút", "min")} · {item.timezone}
                  </Text>
                </View>

                {/* Info Column */}
                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      styles.className,
                      { color: isDarkMode ? "#f8fafc" : "#0f172a" },
                    ]}
                  >
                    {item.name}
                  </Text>
                  <Text
                    style={[
                      styles.coachText,
                      { color: isDarkMode ? "#cbd5e1" : "#475569" },
                    ]}
                  >
                    {item.price == null
                      ? l("Giá chưa được thiết lập", "Price not set")
                      : item.price === 0
                        ? l("Miễn phí", "Free")
                        : new Intl.NumberFormat(dateLocale, {
                            style: "currency",
                            currency: item.currency,
                          }).format(item.price)}
                  </Text>
                  {item.isPrivate && (
                    <Text style={styles.coachText}>
                      {privateCapacityMissing
                        ? l("Lớp riêng tư · Chưa thiết lập sĩ số", "Private class · Capacity not set")
                        : l(`Lớp riêng tư · ${item.capacity} chỗ`, `Private class · ${item.capacity} spots`)}
                    </Text>
                  )}
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginVertical: 1 }}>
                    <StuvinIcon name="User" size={13} color={isDarkMode ? "#cbd5e1" : "#475569"} />
                    <Text
                      style={[
                        styles.coachText,
                        { color: isDarkMode ? "#cbd5e1" : "#475569" },
                      ]}
                    >
                      {item.teacherName}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginVertical: 1 }}>
                    <StuvinIcon name="MapPin" size={13} color={isDarkMode ? "#94a3b8" : "#64748b"} />
                    <Text
                      style={[
                        styles.roomText,
                        { color: isDarkMode ? "#94a3b8" : "#64748b" },
                      ]}
                    >
                      {item.roomName}
                    </Text>
                  </View>
                </View>

                {/* Spot & Credit Pill */}
                <View style={styles.metaCol}>
                  <View
                    style={[
                      styles.spotBadge,
                      {
                        backgroundColor: item.isFull ? "#fee2e2" : "#dcfce7",
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.spotText,
                        { color: item.isFull ? "#b91c1c" : "#15803d" },
                      ]}
                    >
                      {privateCapacityMissing
                        ? l("Chưa mở đặt chỗ", "Booking closed")
                        : item.isFull
                          ? l("Hết chỗ", "Full")
                          : item.availableSpots == null
                            ? l("Không giới hạn", "Unlimited")
                            : l(`Còn ${item.availableSpots} chỗ`, `${item.availableSpots} spots left`)}
                    </Text>
                  </View>
                </View>
              </View>

              {item.description && (
                <Text
                  style={[
                    styles.classDesc,
                    { color: isDarkMode ? "#94a3b8" : "#64748b" },
                  ]}
                  numberOfLines={2}
                >
                  {item.description}
                </Text>
              )}

              {/* Action Buttons */}
              <View style={styles.cardActionsRow}>
                <Pressable
                  onPress={() =>
                    onNavigate("ClassDetailModal", {
                      classScheduleId: item.id,
                      sessionId: item.classSessionId,
                    })
                  }
                  style={[
                    styles.detailBtn,
                    { borderColor: isDarkMode ? "#475569" : "#cbd5e1" },
                  ]}
                >
                  <Text
                    style={[
                      styles.detailBtnText,
                      { color: isDarkMode ? "#cbd5e1" : "#475569" },
                    ]}
                  >
                    {l("Chi tiết", "Details")}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => handleBookClass(item)}
                  disabled={
                    item.bookedByMe ||
                    isBookingThis ||
                    privateCapacityMissing ||
                    (item.isFull && !item.enableWaitlist)
                  }
                  style={[
                    styles.bookBtn,
                    item.isFull && styles.waitlistBtn,
                    { opacity: isBookingThis ? 0.8 : 1 },
                  ]}
                >
                  {isBookingThis ? (
                    <ActivityIndicator color="#ffffff" />
                  ) : (
                    <Text style={styles.bookBtnText}>
                      {item.bookedByMe
                        ? l("Đã đặt chỗ", "Booked")
                        : privateCapacityMissing
                          ? l("Chưa mở đặt chỗ", "Booking closed")
                          : item.isFull
                            ? item.enableWaitlist
                              ? l("Vào hàng chờ", "Join waitlist")
                              : l("Đã đầy", "Full")
                            : l("Đặt chỗ ngay", "Book now")}
                    </Text>
                  )}
                </Pressable>
              </View>
            </View>
          );
        }}
        ListEmptyComponent={
          !loading && !loadError ? (
            <View style={styles.emptyWrap}>
              <View style={{ marginBottom: 10 }}>
                <StuvinIcon
                  name={!activeTenant && classesList.length === 0 ? "MapPin" : "CalendarBlank"}
                  size={36}
                  color={isDarkMode ? "#818cf8" : "#4f46e5"}
                />
              </View>
              <Text
                style={[
                  styles.emptyTitle,
                  { color: isDarkMode ? "#f8fafc" : "#0f172a" },
                ]}
              >
                {!activeTenant && classesList.length === 0
                  ? l("Bạn chưa tham gia studio nào", "You haven't joined any studio yet")
                  : hasActiveFilter
                    ? l("Không có lớp phù hợp bộ lọc", "No classes match your filter")
                    : l("Studio chưa có lịch lớp sắp tới", "No upcoming classes scheduled yet")}
              </Text>
              <Text
                style={[
                  styles.emptySub,
                  { color: isDarkMode ? "#94a3b8" : "#64748b" },
                ]}
              >
                {!activeTenant && classesList.length === 0
                  ? l(
                      "Khám phá và tham gia studio trên STUVIN để xem thời khóa biểu và đặt lớp.",
                      "Discover and join a studio on STUVIN to view class schedules and book sessions.",
                    )
                  : hasActiveFilter
                    ? l(
                        "Thử chọn tất cả ngày hoặc xóa từ khóa tìm kiếm để xem thêm lớp.",
                        "Try viewing all dates or clearing your search filter.",
                      )
                    : l(
                        "Lịch lớp mới sẽ hiển thị tại đây ngay khi studio mở đăng ký.",
                        "New sessions will appear here as soon as your studio opens registration.",
                      )}
              </Text>
              {!activeTenant && classesList.length === 0 ? (
                <Pressable
                  onPress={() => onNavigate("DiscoverStudios")}
                  style={styles.emptyActionBtn}
                >
                  <Text style={styles.emptyActionText}>
                    {l("Khám phá studio", "Discover studios")}
                  </Text>
                </Pressable>
              ) : hasActiveFilter ? (
                <Pressable
                  onPress={() => {
                    setSelectedDateIso("ALL");
                    setSelectedCategory("ALL");
                    setSearchQuery("");
                  }}
                  style={styles.emptyActionBtn}
                >
                  <Text style={styles.emptyActionText}>
                    {l("Xem tất cả lớp", "Show all classes")}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingTop: 12,
    paddingHorizontal: 16,
    paddingBottom: 10,
    borderBottomWidth: 1,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
  },
  backBtn: {
    marginRight: 10,
    padding: 4,
  },
  backText: {
    fontSize: 18,
    color: "#4f46e5",
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: "800",
  },
  headerSub: {
    fontSize: 12,
  },
  bookPtBtn: {
    backgroundColor: "#ede9fe",
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 14,
  },
  bookPtText: {
    color: "#4f46e5",
    fontSize: 12,
    fontWeight: "700",
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 40,
    marginBottom: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    paddingVertical: 0,
  },
  emptyActionBtn: {
    marginTop: 16,
    backgroundColor: "#4f46e5",
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 20,
  },
  emptyActionText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "700",
  },
  dateStrip: {
    flexDirection: "row",
    gap: 8,
    paddingVertical: 4,
  },
  dateChip: {
    width: 60,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  dateChipActive: {
    shadowColor: "#4f46e5",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
  },
  dateDayName: {
    fontSize: 11,
    fontWeight: "600",
    marginBottom: 2,
  },
  dateNum: {
    fontSize: 16,
    fontWeight: "800",
  },
  categoriesRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 10,
  },
  categoryPill: {
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  categoryPillActive: {
    backgroundColor: "#ede9fe",
  },
  categoryText: {
    fontSize: 12,
    fontWeight: "600",
  },
  categoryTextActive: {
    color: "#4f46e5",
    fontWeight: "700",
  },
  listContent: {
    padding: 16,
    paddingBottom: 40,
  },
  errorText: {
    color: "#ef4444",
    textAlign: "center",
    paddingVertical: 12,
  },
  classCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginBottom: 12,
  },
  classCardHeader: {
    flexDirection: "row",
    gap: 12,
    alignItems: "flex-start",
  },
  timeCol: {
    alignItems: "center",
    width: 78,
  },
  startTime: {
    fontSize: 15,
    fontWeight: "800",
    textAlign: "center",
  },
  durationText: {
    fontSize: 11,
    marginTop: 2,
    textAlign: "center",
  },
  className: {
    fontSize: 15,
    fontWeight: "700",
  },
  coachText: {
    fontSize: 12,
    marginTop: 3,
  },
  roomText: {
    fontSize: 11,
    marginTop: 2,
  },
  metaCol: {
    alignItems: "flex-end",
  },
  spotBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    marginBottom: 4,
  },
  spotText: {
    fontSize: 11,
    fontWeight: "700",
  },
  creditReq: {
    fontSize: 11,
    fontWeight: "700",
  },
  classDesc: {
    fontSize: 12,
    lineHeight: 16,
    marginTop: 8,
  },
  cardActionsRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
    paddingTop: 10,
  },
  detailBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  detailBtnText: {
    fontSize: 13,
    fontWeight: "600",
  },
  bookBtn: {
    flex: 2,
    backgroundColor: "#4f46e5",
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  waitlistBtn: {
    backgroundColor: "#f59e0b",
  },
  bookBtnText: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "700",
  },
  emptyWrap: {
    alignItems: "center",
    paddingVertical: 40,
  },
  emptyEmoji: {
    fontSize: 40,
    marginBottom: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "700",
  },
  emptySub: {
    fontSize: 13,
    marginTop: 4,
    textAlign: "center",
  },
});
