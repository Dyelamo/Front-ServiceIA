import React, { useCallback, useMemo, useState } from "react";

import {
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { colors, layout, radius, spacing } from "../../../theme/index";

import { Button, Card, EmptyState, ErrorState, Input, Skeleton } from "../../../shared/ui/index";

import { AppHeader, ResponsiveContainer, Screen } from "../../../shared/layout/index";

import { useResponsive } from "../../../shared/hooks/useResponsive";
import { getApiErrorMessage } from "../../../core/errors/error-message";
import { formatCOP, formatDate } from "../../../utils";

import {
  createWompiRecharge,
  fetchProviderBalance,
  fetchProviderRecharges,
} from "../api/wallet.api";
import TransactionItem from "../components/TransactionItem";
import WompiTestPanel from "../components/WompiTestPanel";
import ProfessionalNotificationButton from "../../notifications/components/ProfessionalNotificationButton";

const MIN_RECHARGE_AMOUNT = 10000;

const PRESET_AMOUNTS = [
  { id: "10000", value: 10000, label: "$10.000" },
  { id: "20000", value: 20000, label: "$20.000" },
  { id: "50000", value: 50000, label: "$50.000" },
];

const RECHARGE_STATUS_META = {
  pendiente: { label: "Pendiente", bg: "#FEF3C7", color: "#B45309", icon: "time-outline" },
  aprobada: { label: "Aprobada", bg: "#DCFCE7", color: "#15803D", icon: "checkmark-circle" },
  rechazada: { label: "Rechazada", bg: "#FEE2E2", color: "#B91C1C", icon: "close-circle" },
  anulada: { label: "Anulada", bg: "#F1F5F9", color: "#475569", icon: "ban-outline" },
  error: { label: "Error", bg: "#FEE2E2", color: "#B91C1C", icon: "alert-circle" },
};

export default function BalanceScreen({ navigation }) {
  const { isDesktop } = useResponsive();
  const queryClient = useQueryClient();

  const [selectedOption, setSelectedOption] = useState("20000");
  const [customAmount, setCustomAmount] = useState("");
  const [rechargeError, setRechargeError] = useState("");
  const [statusFeedback, setStatusFeedback] = useState(null);

  const {
    data: balanceData,
    isLoading: balanceLoading,
    isError: balanceError,
    isFetching: balanceFetching,
    refetch: refetchBalance,
  } = useQuery({
    queryKey: ["wallet", "balance"],
    queryFn: fetchProviderBalance,
  });

  const {
    data: recharges = [],
    isFetching: rechargesFetching,
    refetch: refetchRecharges,
  } = useQuery({
    queryKey: ["wallet", "recharges"],
    queryFn: fetchProviderRecharges,
  });

  const refreshAll = useCallback(async () => {
    await Promise.all([refetchBalance(), refetchRecharges()]);
  }, [refetchBalance, refetchRecharges]);

  useFocusEffect(
    useCallback(() => {
      refreshAll();
    }, [refreshAll]),
  );

  const parsedCustomAmount = useMemo(() => {
    const digits = customAmount.replace(/[^0-9]/g, "");
    return digits ? Number(digits) : 0;
  }, [customAmount]);

  const effectiveAmount = useMemo(() => {
    if (selectedOption === "other") {
      return parsedCustomAmount;
    }
    return Number(selectedOption) || 0;
  }, [parsedCustomAmount, selectedOption]);

  const isAmountValid = effectiveAmount >= MIN_RECHARGE_AMOUNT;
  const showCustomValidationError =
    selectedOption === "other" && customAmount.trim().length > 0 && !isAmountValid;

  const openWompiCheckout = async (checkoutUrl) => {
    if (!checkoutUrl) {
      throw new Error("El servidor no devolvió la URL de pago de Wompi.");
    }

    if (Platform.OS === "web" && typeof window !== "undefined") {
      const opened = window.open(checkoutUrl, "_blank", "noopener,noreferrer");
      if (!opened) {
        window.location.assign(checkoutUrl);
      }
      return;
    }

    const supported = await Linking.canOpenURL(checkoutUrl);
    if (!supported) {
      throw new Error("No se pudo abrir la pasarela de pagos Wompi.");
    }
    await Linking.openURL(checkoutUrl);
  };

  const rechargeMutation = useMutation({
    mutationFn: createWompiRecharge,
    onSuccess: async (data) => {
      setRechargeError("");
      setStatusFeedback({
        type: "info",
        text: `Pago pendiente creado (${data?.referencia}). Completa el pago en Wompi; tu saldo se actualizará automáticamente cuando Wompi confirme la transacción.`,
      });

      await queryClient.invalidateQueries({ queryKey: ["wallet", "recharges"] });

      try {
        await openWompiCheckout(data?.checkout_url);
      } catch (openErr) {
        setRechargeError(
          openErr?.message || "No pudimos abrir la pasarela de Wompi automáticamente.",
        );
      }
    },
    onError: (err) => {
      setRechargeError(
        getApiErrorMessage(err, "No pudimos iniciar la recarga con Wompi. Intenta nuevamente."),
      );
    },
  });

  const handleStartRecharge = () => {
    setRechargeError("");
    setStatusFeedback(null);

    if (!isAmountValid) {
      setRechargeError(`El valor mínimo de recarga es ${formatCOP(MIN_RECHARGE_AMOUNT)}.`);
      return;
    }

    const isPublicHttpsWeb =
      Platform.OS === "web" &&
      typeof window !== "undefined" &&
      window.location?.protocol === "https:" &&
      !["localhost", "127.0.0.1"].includes(window.location?.hostname);

    const redirectUrl = isPublicHttpsWeb ? window.location.href : null;

    rechargeMutation.mutate({
      monto: effectiveAmount,
      redirectUrl,
    });
  };

  const pendingRecharge = useMemo(() => {
    return recharges.find((r) => r.estado === "pendiente") || null;
  }, [recharges]);

  const availableBalance = Number(balanceData?.saldo_disponible ?? 0);
  const totalBilled = Number(balanceData?.total_facturado_estimado ?? 0);
  const totalCommission = Number(balanceData?.total_comision ?? 0);
  const transactions = Array.isArray(balanceData?.trabajos) ? balanceData.trabajos : [];
  const refreshing = (balanceFetching || rechargesFetching) && !balanceLoading;

  if (balanceLoading) {
    return (
      <Screen>
        <AppHeader
          title="Saldo y recargas"
          onBack={() => navigation.goBack()}
          maxWidth={layout.content.wide}
          action={<ProfessionalNotificationButton navigation={navigation} />}
        />
        <ResponsiveContainer maxWidth={layout.content.wide} style={styles.container}>
          <Skeleton height={160} style={styles.skeleton} />
          <Skeleton height={220} />
        </ResponsiveContainer>
      </Screen>
    );
  }

  if (balanceError && !balanceData) {
    return (
      <Screen>
        <AppHeader
          title="Saldo y recargas"
          onBack={() => navigation.goBack()}
          maxWidth={layout.content.wide}
          action={<ProfessionalNotificationButton navigation={navigation} />}
        />
        <ResponsiveContainer maxWidth={layout.content.wide} style={styles.container}>
          <ErrorState
            title="No pudimos cargar tu saldo"
            description="Verifica tu conexión e intenta nuevamente."
            onRetry={refreshAll}
            retrying={balanceFetching}
          />
        </ResponsiveContainer>
      </Screen>
    );
  }

  return (
    <Screen
      scroll
      backgroundColor={colors.background}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refreshAll} />}>
      <AppHeader
        title="Saldo y recargas"
        onBack={() => navigation.goBack()}
        maxWidth={layout.content.wide}
        action={<ProfessionalNotificationButton navigation={navigation} />}
      />

      <ResponsiveContainer maxWidth={layout.content.wide} style={styles.container}>
        <View style={styles.heading}>
          <Text style={styles.title}>Saldo y recargas</Text>
          <Text style={styles.subtitle}>
            Recarga tu saldo mediante Wompi y consulta tus movimientos recientes.
          </Text>
        </View>

        {__DEV__ ? <WompiTestPanel /> : null}

        {/* TARJETA DE SALDO DISPONIBLE */}
        <View style={[styles.balanceCard, isDesktop && styles.balanceCardDesktop]}>
          <View>
            <View style={styles.balanceHeader}>
              <Ionicons name="wallet-outline" size={18} color={colors.white} />
              <Text style={styles.balanceLabel}>Saldo disponible</Text>
            </View>

            <Text style={styles.balanceValue}>{formatCOP(availableBalance)}</Text>
          </View>

          <View style={[styles.balanceMeta, isDesktop && styles.balanceMetaDesktop]}>
            <View style={styles.wompiPill}>
              <Ionicons name="shield-checkmark-outline" size={15} color={colors.primaryDark} />
              <Text style={styles.wompiPillText}>Pagos seguros con Wompi</Text>
            </View>
          </View>
        </View>

        {/* ESTADO DE PAGO PENDIENTE / FEEDBACK */}
        {statusFeedback ? (
          <View
            style={[
              styles.feedbackBanner,
              statusFeedback.type === "success"
                ? styles.feedbackSuccess
                : statusFeedback.type === "error"
                  ? styles.feedbackError
                  : styles.feedbackInfo,
            ]}>
            <Ionicons
              name={
                statusFeedback.type === "success"
                  ? "checkmark-circle-outline"
                  : statusFeedback.type === "error"
                    ? "alert-circle-outline"
                    : "information-circle-outline"
              }
              size={20}
              color={
                statusFeedback.type === "success"
                  ? "#15803D"
                  : statusFeedback.type === "error"
                    ? "#B91C1C"
                    : colors.primaryDark
              }
            />
            <Text style={styles.feedbackText}>{statusFeedback.text}</Text>
          </View>
        ) : null}

        {pendingRecharge?.checkout_url ? (
          <Card variant="outlined" style={styles.pendingCard}>
            <View style={styles.pendingRow}>
              <View style={styles.pendingInfo}>
                <Text style={styles.pendingTitle}>
                  Recarga pendiente · {formatCOP(pendingRecharge.monto)}
                </Text>
                <Text style={styles.pendingRef}>
                  Ref: {pendingRecharge.referencia} · Esperando confirmación de Wompi
                </Text>
              </View>

              <View style={styles.pendingActions}>
                <Button
                  variant="outline"
                  size="sm"
                  fullWidth={false}
                  onPress={() => openWompiCheckout(pendingRecharge.checkout_url)}>
                  Ir a Wompi
                </Button>
              </View>
            </View>
          </Card>
        ) : null}

        {/* RECARGA CON WOMPI */}
        <Card variant="outlined" style={styles.rechargeCard}>
          <View style={styles.rechargeHeader}>
            <View style={styles.rechargeIcon}>
              <Ionicons name="card-outline" size={20} color={colors.primary} />
            </View>
            <View style={styles.rechargeHeaderCopy}>
              <Text style={styles.rechargeTitle}>Recargar saldo</Text>
              <Text style={styles.rechargeSubtitle}>
                Elige un monto o digita el valor que deseas recargar (mínimo $10.000 COP).
              </Text>
            </View>
          </View>

          <View style={styles.amountGrid}>
            {PRESET_AMOUNTS.map((option) => {
              const selected = selectedOption === option.id;
              return (
                <Pressable
                  key={option.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  disabled={rechargeMutation.isPending}
                  onPress={() => {
                    setSelectedOption(option.id);
                    setRechargeError("");
                  }}
                  style={({ pressed }) => [
                    styles.amountChip,
                    selected && styles.amountChipSelected,
                    pressed && styles.pressed,
                  ]}>
                  <Text
                    style={[styles.amountChipText, selected && styles.amountChipTextSelected]}>
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}

            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: selectedOption === "other" }}
              disabled={rechargeMutation.isPending}
              onPress={() => {
                setSelectedOption("other");
                setRechargeError("");
              }}
              style={({ pressed }) => [
                styles.amountChip,
                selectedOption === "other" && styles.amountChipSelected,
                pressed && styles.pressed,
              ]}>
              <Text
                style={[
                  styles.amountChipText,
                  selectedOption === "other" && styles.amountChipTextSelected,
                ]}>
                Otro valor
              </Text>
            </Pressable>
          </View>

          {selectedOption === "other" ? (
            <View style={styles.customInputWrapper}>
              <Input
                label="Valor a recargar (COP)"
                placeholder="Ej. 30000"
                keyboardType="numeric"
                value={customAmount}
                editable={!rechargeMutation.isPending}
                onChangeText={(value) => {
                  setCustomAmount(value.replace(/[^0-9]/g, ""));
                  setRechargeError("");
                }}
                error={
                  showCustomValidationError
                    ? `El monto mínimo es ${formatCOP(MIN_RECHARGE_AMOUNT)}`
                    : undefined
                }
                helperText="Ingresa un valor mayor o igual a $10.000 COP"
              />
            </View>
          ) : null}

          {rechargeError ? (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle-outline" size={18} color={colors.error} />
              <Text style={styles.errorText}>{rechargeError}</Text>
            </View>
          ) : null}

          <View style={styles.rechargeFooter}>
            <View>
              <Text style={styles.summaryLabel}>Total a recargar</Text>
              <Text style={styles.summaryAmount}>{formatCOP(effectiveAmount)}</Text>
            </View>

            <View style={[styles.rechargeBtnWrap, isDesktop && styles.rechargeBtnDesktop]}>
              <Button
                onPress={handleStartRecharge}
                disabled={!isAmountValid || rechargeMutation.isPending}
                loading={rechargeMutation.isPending}
                loadingLabel="Generando pago..."
                leftIcon={<Ionicons name="arrow-forward-circle-outline" size={18} color="#FFFFFF" />}>
                Hacer recarga
              </Button>
            </View>
          </View>
        </Card>

        {/* RESUMEN DE SERVICIOS */}
        <View style={styles.stats}>
          <View style={[styles.statWrapper, isDesktop && styles.statWrapperDesktop]}>
            <Card variant="outlined" style={styles.statCard}>
              <Text style={styles.statLabel}>Total facturado estimado</Text>
              <Text style={styles.statValue}>{formatCOP(totalBilled)}</Text>
            </Card>
          </View>

          <View style={[styles.statWrapper, isDesktop && styles.statWrapperDesktop]}>
            <Card variant="outlined" style={styles.statCard}>
              <Text style={styles.statLabel}>Comisión plataforma (7%)</Text>
              <Text style={[styles.statValue, styles.commissionValue]}>
                -{formatCOP(totalCommission)}
              </Text>
            </Card>
          </View>
        </View>

        {/* HISTORIAL DE RECARGAS */}
        <View style={styles.sectionHeading}>
          <Text style={styles.sectionTitle}>Historial de recargas</Text>
        </View>

        {recharges.length === 0 ? (
          <EmptyState
            compact
            icon="card-outline"
            title="Sin recargas registradas"
            description="Cuando hagas una recarga con Wompi aparecerá aquí con su estado."
          />
        ) : (
          <Card variant="outlined" style={styles.transactionsCard}>
            {recharges.map((recarga) => {
              const meta = RECHARGE_STATUS_META[recarga.estado] || RECHARGE_STATUS_META.pendiente;
              return (
                <View key={recarga.id || recarga.referencia} style={styles.rechargeItem}>
                  <View style={[styles.rechargeItemIcon, { backgroundColor: meta.bg }]}>
                    <Ionicons name={meta.icon} size={20} color={meta.color} />
                  </View>

                  <View style={styles.rechargeItemCopy}>
                    <Text style={styles.rechargeItemTitle}>
                      Recarga Wompi · {recarga.metodo_pago || "Pasarela"}
                    </Text>
                    <Text style={styles.rechargeItemMeta}>
                      Ref: {recarga.referencia} · {formatDate(recarga.created_at) || "Reciente"}
                    </Text>
                  </View>

                  <View style={styles.rechargeItemRight}>
                    <Text style={styles.rechargeItemAmount}>+{formatCOP(recarga.monto)}</Text>
                    <View style={[styles.statusBadge, { backgroundColor: meta.bg }]}>
                      <Text style={[styles.statusBadgeText, { color: meta.color }]}>
                        {meta.label}
                      </Text>
                    </View>
                  </View>
                </View>
              );
            })}
          </Card>
        )}

        {/* MOVIMIENTOS DE SERVICIOS */}
        <View style={styles.sectionHeading}>
          <Text style={styles.sectionTitle}>Movimientos de servicios</Text>
        </View>

        {transactions.length === 0 ? (
          <EmptyState
            compact
            icon="wallet-outline"
            title="Sin movimientos"
            description="Tus movimientos aparecerán aquí cuando tengas servicios conectados."
          />
        ) : (
          <Card variant="outlined" style={styles.transactionsCard}>
            {transactions.map((transaction) => (
              <TransactionItem
                key={transaction.id}
                transaction={{
                  ...transaction,
                  date: formatDate(transaction.date) || transaction.date || "Reciente",
                }}
              />
            ))}
          </Card>
        )}
      </ResponsiveContainer>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingVertical: spacing.xxl,
  },

  skeleton: {
    marginBottom: spacing.lg,
  },

  heading: {
    marginBottom: spacing.xl,
  },

  title: {
    color: colors.text,
    fontSize: 26,
    fontWeight: "800",
  },

  subtitle: {
    color: colors.textSecondary,
    fontSize: 14,
    marginTop: spacing.xs,
  },

  balanceCard: {
    backgroundColor: colors.primary,
    borderRadius: radius.lg,
    padding: spacing.xxl,
  },

  balanceCardDesktop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  balanceHeader: {
    flexDirection: "row",
    alignItems: "center",
  },

  balanceLabel: {
    color: colors.white,
    fontSize: 13,
    marginLeft: spacing.sm,
    opacity: 0.88,
  },

  balanceValue: {
    color: colors.white,
    fontSize: 34,
    fontWeight: "800",
    marginTop: spacing.sm,
  },

  balanceMeta: {
    marginTop: spacing.lg,
  },

  balanceMetaDesktop: {
    marginTop: 0,
  },

  wompiPill: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.primaryLight,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
  },

  wompiPillText: {
    color: colors.primaryDark,
    fontSize: 12,
    fontWeight: "700",
  },

  feedbackBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    marginTop: spacing.lg,
  },

  feedbackInfo: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primarySoft,
  },

  feedbackSuccess: {
    backgroundColor: "#F0FDF4",
    borderColor: "#BBF7D0",
  },

  feedbackError: {
    backgroundColor: "#FEF2F2",
    borderColor: "#FECACA",
  },

  feedbackText: {
    flex: 1,
    color: colors.text,
    fontSize: 13,
    lineHeight: 19,
  },

  pendingCard: {
    marginTop: spacing.lg,
    padding: spacing.lg,
    backgroundColor: "#FFFBEB",
    borderColor: "#FDE68A",
  },

  pendingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: spacing.md,
  },

  pendingInfo: {
    flex: 1,
    minWidth: 200,
  },

  pendingTitle: {
    color: "#92400E",
    fontSize: 14,
    fontWeight: "800",
  },

  pendingRef: {
    color: "#B45309",
    fontSize: 12,
    marginTop: 2,
  },

  pendingActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },

  rechargeCard: {
    marginTop: spacing.xl,
    padding: spacing.xl,
  },

  rechargeHeader: {
    flexDirection: "row",
    alignItems: "center",
  },

  rechargeIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: colors.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },

  rechargeHeaderCopy: {
    flex: 1,
    marginLeft: spacing.md,
  },

  rechargeTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "800",
  },

  rechargeSubtitle: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 2,
  },

  amountGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginTop: spacing.xl,
  },

  amountChip: {
    minWidth: 110,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },

  amountChipSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight,
  },

  amountChipText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "700",
  },

  amountChipTextSelected: {
    color: colors.primaryDark,
  },

  pressed: {
    opacity: 0.8,
  },

  customInputWrapper: {
    marginTop: spacing.lg,
    maxWidth: 360,
  },

  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
  },

  errorText: {
    flex: 1,
    color: "#B91C1C",
    fontSize: 13,
    lineHeight: 18,
  },

  rechargeFooter: {
    marginTop: spacing.xl,
    paddingTop: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: spacing.md,
  },

  summaryLabel: {
    color: colors.textSecondary,
    fontSize: 12,
  },

  summaryAmount: {
    color: colors.text,
    fontSize: 22,
    fontWeight: "800",
    marginTop: 2,
  },

  rechargeBtnWrap: {
    width: "100%",
  },

  rechargeBtnDesktop: {
    width: 220,
  },

  stats: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginHorizontal: -6,
    marginTop: spacing.lg,
  },

  statWrapper: {
    width: "100%",
    padding: 6,
  },

  statWrapperDesktop: {
    width: "50%",
  },

  statCard: {
    width: "100%",
    height: "100%",
    padding: spacing.lg,
  },

  statLabel: {
    color: colors.textSecondary,
    fontSize: 12,
  },

  statValue: {
    color: colors.text,
    fontSize: 20,
    fontWeight: "800",
    marginTop: spacing.xs,
  },

  commissionValue: {
    color: colors.error,
  },

  sectionHeading: {
    marginTop: spacing.xxxl,
    marginBottom: spacing.md,
  },

  sectionTitle: {
    color: colors.text,
    fontSize: 19,
    fontWeight: "700",
  },

  transactionsCard: {
    paddingHorizontal: spacing.lg,
  },

  rechargeItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },

  rechargeItemIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },

  rechargeItemCopy: {
    flex: 1,
    minWidth: 0,
    marginLeft: spacing.md,
  },

  rechargeItemTitle: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "700",
  },

  rechargeItemMeta: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },

  rechargeItemRight: {
    alignItems: "flex-end",
    marginLeft: spacing.sm,
  },

  rechargeItemAmount: {
    color: colors.primaryDark,
    fontSize: 14,
    fontWeight: "800",
  },

  statusBadge: {
    marginTop: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },

  statusBadgeText: {
    fontSize: 11,
    fontWeight: "700",
  },
});
