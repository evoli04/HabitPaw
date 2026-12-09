import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useAppTheme } from '../../hooks/useAppTheme';
import { createStyles } from './ProgressBarChart.styles';

const WEEKDAY_SHORT = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];

function formatIsoDayLabel(dateString) {
  if (!dateString) return '';
  const [year, month, day] = dateString.split('-').map(Number);
  if (!year || !month || !day) return dateString;
  return new Intl.DateTimeFormat('tr-TR', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

function getDayNumber(dateString) {
  if (!dateString) return '';
  const parts = dateString.split('-');
  return String(Number(parts[2] ?? ''));
}

export default function ProgressBarChart({ points = [], range = 'week' }) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [selectedDate, setSelectedDate] = useState(null);

  useEffect(() => {
    setSelectedDate(points.length > 0 ? points[points.length - 1].date : null);
  }, [points, range]);

  const selectedPoint = useMemo(
    () => points.find((point) => point.date === selectedDate) ?? points[points.length - 1] ?? null,
    [points, selectedDate],
  );

  const isMonth = range === 'month';

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Günlük tamamlanma</Text>
        <Text style={styles.subtitle}>
          {isMonth ? 'Bu ay' : 'Son 7 gün'}
        </Text>
      </View>

      {selectedPoint ? (
        <View style={styles.selectedPill}>
          <Text style={styles.selectedDate}>{formatIsoDayLabel(selectedPoint.date)}</Text>
          <Text style={styles.selectedValue}>
            {selectedPoint.scheduled === 0
              ? 'Planlı alışkanlık yok'
              : `${selectedPoint.completed}/${selectedPoint.scheduled} tamamlandı (%${selectedPoint.percent})`}
          </Text>
        </View>
      ) : null}

      <View style={[styles.chartRow, isMonth && styles.chartRowMonth]}>
        {points.map((point, index) => {
          const isSelected = selectedPoint?.date === point.date;
          const hasSchedule = point.scheduled > 0;
          const barHeightPercent = hasSchedule
            ? point.percent > 0
              ? Math.max(point.percent, 8)
              : 0
            : 0;
          const barColor =
            point.percent === 100 && hasSchedule
              ? colors.success
              : isSelected
                ? colors.primary
                : colors.secondary;

          const dayNum = Number(getDayNumber(point.date));
          const showMonthTick =
            !isMonth ||
            index === 0 ||
            index === points.length - 1 ||
            dayNum % 5 === 0;
          const xLabel = isMonth
            ? showMonthTick
              ? String(dayNum)
              : ''
            : WEEKDAY_SHORT[point.weekday] ?? getDayNumber(point.date);

          return (
            <Pressable
              key={point.date}
              accessibilityRole="button"
              accessibilityLabel={`${formatIsoDayLabel(point.date)}: yüzde ${point.percent}`}
              onPress={() => setSelectedDate(point.date)}
              style={[styles.barColumn, isMonth && styles.barColumnMonth]}
            >
              {!isMonth ? (
                <Text
                  maxFontSizeMultiplier={1.35}
                  style={[styles.topValue, isSelected && styles.topValueSelected]}
                >
                  {hasSchedule ? `%${point.percent}` : '—'}
                </Text>
              ) : null}
              <View
                style={[
                  styles.track,
                  isMonth && styles.trackMonth,
                  !hasSchedule && styles.trackEmpty,
                  isSelected && styles.trackSelected,
                ]}
              >
                {barHeightPercent > 0 ? (
                  <View
                    style={[
                      styles.fill,
                      { height: `${barHeightPercent}%`, backgroundColor: barColor },
                    ]}
                  />
                ) : null}
              </View>
              <Text
                maxFontSizeMultiplier={1.35}
                numberOfLines={1}
                style={[
                  styles.xLabel,
                  isMonth && styles.xLabelMonth,
                  isSelected && styles.xLabelSelected,
                ]}
              >
                {xLabel}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.legendRow}>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: colors.success }]} />
          <Text style={styles.legendText}>%100 gün</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: colors.secondary }]} />
          <Text style={styles.legendText}>Kısmi</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: colors.progressTrack }]} />
          <Text style={styles.legendText}>Tamamlanmadı</Text>
        </View>
      </View>
    </View>
  );
}
