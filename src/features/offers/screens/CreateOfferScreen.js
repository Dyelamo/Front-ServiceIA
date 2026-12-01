import React, { useEffect, useState } from "react";

import { Image, StyleSheet, Text, View } from "react-native";

import { Ionicons } from "@expo/vector-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Controller, useForm, useWatch } from "react-hook-form";

import { colors, layout, radius, spacing } from "../../../theme/index";

import { Button, Card, Input, TextArea } from "../../../shared/ui/index";

import { AppHeader, ResponsiveContainer, Screen } from "../../../shared/layout/index";

import { useResponsive } from "../../../shared/hooks/useResponsive";
import { getApiErrorMessage } from "../../../core/errors/error-message";
import { queryKeys } from "../../../core/query/query-keys";
import { useProfessionalAvailability } from "../../professional/hooks/useProfessionalAvailability";
import { resolveCategoryIcon } from "../../catalog/utils/category-presentation";
import { publicationDistance } from "../../location/location";
import { fetchPublicationById } from "../../requests/api/requests.api";

import { categories } from "../../requests/data/categories";
import { getReferenceImage, getRequestImages } from "../../requests/utils/requestImages";
import { formatCOP } from "../../../utils";

import { createProfessionalOffer } from "../api/offers.api";
import { offerSchema } from "../schema/offer.schema";
import ProfessionalNotificationButton from "../../notifications/components/ProfessionalNotificationButton";

const URGENCY_LABELS = {
  ahora: "Lo antes posible",

  hoy: "Hoy",

  "esta semana": "Esta semana",

  "no tengo prisa": "No tengo prisa",
};

export default function CreateOfferScreen({ navigation, route }) {
  const initialRequest = route?.params?.request;
  const { data: request = initialRequest } = useQuery({
    queryKey: queryKeys.publicationDetail(initialRequest?.id),
    queryFn: () => fetchPublicationById(initialRequest.id),
    enabled: Boolean(initialRequest?.id),
  });

  const { isDesktop } = useResponsive();
  const { isAvailable, saldo } = useProfessionalAvailability();
  const queryClient = useQueryClient();
  const [error, setError] = useState("");
  const [imageFailed, setImageFailed] = useState(false);
  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(offerSchema),
    defaultValues: { price: "", availability: "", message: "" },
    mode: "onTouched",
  });
  const priceValue = useWatch({ control, name: "price" }) || "";
  const message = useWatch({ control, name: "message" }) || "";
  const estimatedCommission = Math.round((Number(priceValue) || 0) * 0.07);
  const exceedsBalanceForCommission = estimatedCommission > 0 && estimatedCommission > saldo;

  const categoryId = request?.categoria_id || request?.categoryId;
  const category = categories.find((item) => item.id === categoryId);

  const categoryName =
    request?.categoryName ||
    category?.label ||
    category?.name ||
    request?.categoria?.nombre ||
    "Servicio";

  const urgency =
    request?.urgencyLabel ||
    URGENCY_LABELS[request?.urgencia || request?.urgency] ||
    request?.urgencia ||
    request?.urgency ||
    "No especificada";

  const images = getRequestImages(request);
  const referenceImage = getReferenceImage(request);

  useEffect(() => {
    setImageFailed(false);
  }, [referenceImage]);

  const createOfferMutation = useMutation({
    mutationFn: createProfessionalOffer,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.professionalOffers }),
        queryClient.invalidateQueries({ queryKey: queryKeys.professionalRequests }),
        queryClient.invalidateQueries({ queryKey: queryKeys.professionalProfile }),
        queryClient.invalidateQueries({ queryKey: ["wallet", "balance"] }),
      ]);
      navigation.navigate("ProfessionalTabs", {
        screen: "ProfessionalOffers",
        params: { offerSent: true },
      });
    },
    onError: (err) => {
      console.error("Error enviando oferta:", err);
      const backendDetail = err?.response?.data?.detail;
      setError(
        err?.response?.status === 409
          ? typeof backendDetail === "string"
            ? backendDetail
            : "No puedes enviar esta oferta porque ya existe una postulación activa o tienes un servicio en curso."
          : getApiErrorMessage(err, "No pudimos enviar la oferta. Intenta nuevamente."),
      );
    },
  });

  const submitOffer = ({ price, availability, message: offerMessage }) => {
    if (
      !request?.id ||
      createOfferMutation.isPending ||
      !isAvailable ||
      exceedsBalanceForCommission
    ) {
      return;
    }
    setError("");
    createOfferMutation.mutate({
      publicationId: request.id,
      price: Number(price),
      availability: availability.trim(),
      message: offerMessage.trim(),
    });
  };

  const loading = createOfferMutation.isPending;

  if (!request) {
    return (
      <Screen>
        <AppHeader
          title="Enviar oferta"
          onBack={loading ? undefined : () => navigation.goBack()}
          maxWidth={layout.content.wide}
          action={<ProfessionalNotificationButton navigation={navigation} />}
        />

        <ResponsiveContainer maxWidth={layout.content.medium} style={styles.container}>
          <Text style={styles.missingText}>No encontramos la solicitud para crear la oferta.</Text>
        </ResponsiveContainer>
      </Screen>
    );
  }

  return (
    <Screen scroll backgroundColor={colors.background}>
      <AppHeader
        title="Enviar oferta"
        onBack={() => navigation.goBack()}
        maxWidth={layout.content.wide}
        action={<ProfessionalNotificationButton navigation={navigation} />}
      />

      <ResponsiveContainer maxWidth={layout.content.wide} style={styles.container}>
        <View style={[styles.columns, !isDesktop && styles.columnsMobile]}>
          {/* RESUMEN */}

          <View style={[styles.summaryColumn, !isDesktop && styles.fullColumn]}>
            <Card variant="outlined" style={styles.summaryCard}>
              {referenceImage && !imageFailed ? (
                <View style={styles.summaryMedia}>
                  <Image
                    source={{ uri: referenceImage }}
                    style={styles.summaryImage}
                    resizeMode="cover"
                    onError={() => setImageFailed(true)}
                  />
                  {images.length > 1 ? (
                    <View style={styles.summaryImageCount}>
                      <Ionicons name="images-outline" size={12} color={colors.white} />
                      <Text style={styles.summaryImageCountText}>{images.length} fotos</Text>
                    </View>
                  ) : null}
                </View>
              ) : null}

              <View style={styles.summaryHeader}>
                <View style={styles.summaryIcon}>
                  <Ionicons
                    name={request.categoryIcon || resolveCategoryIcon(categoryId, categoryName)}
                    size={23}
                    color={colors.primary}
                  />
                </View>

                <View style={styles.summaryHeaderCopy}>
                  <Text style={styles.summaryEyebrow}>SOLICITUD</Text>

                  <Text style={styles.summaryCategory}>{categoryName}</Text>
                </View>
              </View>

              <Text style={styles.requestDescription}>
                {request.descripcion || "Sin descripción"}
              </Text>

              <View style={styles.divider} />

              <SummaryRow
                icon="location-outline"
                label="Ubicación"
                value={request.location || request.direccion || "Valledupar, Cesar"}
              />

              <View style={styles.summaryGap} />
              <SummaryRow
                icon="navigate-outline"
                label="Distancia"
                value={publicationDistance(request)}
              />
              <View style={styles.summaryGap} />

              <SummaryRow icon="time-outline" label="Urgencia" value={urgency} />
            </Card>
          </View>

          {/* FORMULARIO */}

          <View
            style={[
              styles.formColumn,

              !isDesktop && styles.fullColumn,

              !isDesktop && styles.formMobile,
            ]}>
            <Text style={styles.title}>Prepara tu propuesta</Text>

            <Text style={styles.description}>
              Indica cuánto cobrarías, cuándo puedes realizar el trabajo y cómo puedes ayudar al
              cliente.
            </Text>

            {!isAvailable ? (
              <View style={styles.availabilityNotice}>
                <Ionicons name="briefcase-outline" size={20} color="#9A3412" />
                <Text style={styles.availabilityNoticeText}>
                  Tienes un servicio activo. Cuando se complete o se cancele podrás enviar otra
                  oferta.
                </Text>
              </View>
            ) : exceedsBalanceForCommission ? (
              <View style={styles.availabilityNotice}>
                <Ionicons name="wallet-outline" size={20} color="#9A3412" />
                <View style={styles.errorContent}>
                  <Text style={styles.availabilityNoticeText}>
                    Tu saldo actual ({formatCOP(saldo)}) no alcanza para cubrir el 7% de comisión (
                    {formatCOP(estimatedCommission)}) de esta oferta.
                  </Text>
                  <Button
                    variant="outline"
                    size="sm"
                    fullWidth={false}
                    onPress={() => navigation.navigate("Balance")}
                    style={styles.manageOffersButton}>
                    Recargar saldo
                  </Button>
                </View>
              </View>
            ) : null}

            {error ? (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle-outline" size={20} color={colors.error} />
                <View style={styles.errorContent}>
                  <Text style={styles.errorText}>
                    {Array.isArray(error) ? error[0]?.msg : error?.msg || error}
                  </Text>
                  <Button
                    variant="outline"
                    size="sm"
                    fullWidth={false}
                    onPress={() =>
                      navigation.navigate("ProfessionalTabs", {
                        screen: "ProfessionalOffers",
                      })
                    }
                    style={styles.manageOffersButton}>
                    Administrar mis ofertas
                  </Button>
                </View>
              </View>
            ) : null}

            <Card variant="outlined" style={styles.formCard}>
              <View style={[styles.fieldRow, !isDesktop && styles.fieldRowMobile]}>
                <View style={styles.field}>
                  <Controller
                    control={control}
                    name="price"
                    render={({ field: { onBlur, onChange, value } }) => (
                      <Input
                        label="Precio"
                        placeholder="Ej. 120000"
                        keyboardType="numeric"
                        value={value}
                        onBlur={onBlur}
                        editable={!loading}
                        onChangeText={(nextValue) => {
                          onChange(nextValue.replace(/[^0-9]/g, ""));
                          setError("");
                        }}
                        error={errors.price?.message}
                        helperText={
                          estimatedCommission > 0
                            ? `Comisión del 7%: ${formatCOP(estimatedCommission)} (se descuenta al llegar a un acuerdo; si se cancela se devuelve)`
                            : "Valor en pesos colombianos · Comisión 7% al llegar a un acuerdo"
                        }
                      />
                    )}
                  />
                </View>

                <View style={[styles.field, !isDesktop && styles.fieldMobile]}>
                  <Controller
                    control={control}
                    name="availability"
                    render={({ field: { onBlur, onChange, value } }) => (
                      <Input
                        label="Disponibilidad"
                        placeholder="Ej. Hoy después de las 3:00 p.m."
                        value={value}
                        onBlur={onBlur}
                        editable={!loading}
                        onChangeText={(nextValue) => {
                          onChange(nextValue);
                          setError("");
                        }}
                        error={errors.availability?.message}
                        maxLength={120}
                      />
                    )}
                  />
                </View>
              </View>

              <View style={styles.messageField}>
                <Controller
                  control={control}
                  name="message"
                  render={({ field: { onBlur, onChange, value } }) => (
                    <TextArea
                      label="Mensaje"
                      placeholder="Cuéntale al cliente cómo puedes ayudarlo..."
                      value={value}
                      onBlur={onBlur}
                      editable={!loading}
                      onChangeText={(nextValue) => {
                        onChange(nextValue);
                        setError("");
                      }}
                      error={errors.message?.message}
                      maxLength={500}
                    />
                  )}
                />

                <Text style={styles.counter}>{message.length}/500</Text>
              </View>

              <View style={[styles.action, isDesktop && styles.actionDesktop]}>
                <View style={[styles.actionButton, isDesktop && styles.actionButtonDesktop]}>
                  <Button
                    onPress={handleSubmit(submitOffer)}
                    disabled={loading || !isAvailable || exceedsBalanceForCommission}
                    loading={loading}
                    loadingLabel="Enviando oferta...">
                    Enviar oferta
                  </Button>
                </View>
              </View>
            </Card>
          </View>
        </View>
      </ResponsiveContainer>
    </Screen>
  );
}

function SummaryRow({ icon, label, value }) {
  return (
    <View style={styles.summaryRow}>
      <Ionicons name={icon} size={18} color={colors.primary} />

      <View style={styles.summaryRowCopy}>
        <Text style={styles.summaryLabel}>{label}</Text>

        <Text style={styles.summaryValue}>{value}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingVertical: spacing.xxl,
  },

  columns: {
    flexDirection: "row",

    alignItems: "flex-start",

    gap: spacing.xl,
  },

  columnsMobile: {
    flexDirection: "column",

    gap: 0,
  },

  summaryColumn: {
    flex: 1,

    minWidth: 300,
  },

  formColumn: {
    flex: 2,
  },

  fullColumn: {
    width: "100%",
    minWidth: 0,

    flexGrow: 0,
    flexShrink: 0,
    flexBasis: "auto",
  },

  formMobile: {
    marginTop: spacing.xxl,
  },

  summaryCard: {
    padding: spacing.xl,
  },

  summaryMedia: {
    width: "100%",
    height: 150,
    borderRadius: radius.md,
    overflow: "hidden",
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.lg,
    position: "relative",
  },

  summaryImage: {
    width: "100%",
    height: "100%",
  },

  summaryImageCount: {
    position: "absolute",
    right: spacing.sm,
    bottom: spacing.sm,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: "rgba(15, 23, 42, 0.72)",
  },

  summaryImageCountText: {
    color: colors.white,
    fontSize: 11,
    fontWeight: "700",
  },

  summaryHeader: {
    flexDirection: "row",
    alignItems: "center",
  },

  summaryIcon: {
    width: 46,
    height: 46,

    borderRadius: 13,

    backgroundColor: colors.primaryLight,

    alignItems: "center",
    justifyContent: "center",
  },

  summaryHeaderCopy: {
    flex: 1,

    marginLeft: spacing.md,
  },

  summaryEyebrow: {
    color: colors.textMuted,

    fontSize: 10,
    fontWeight: "800",

    letterSpacing: 0.8,
  },

  summaryCategory: {
    color: colors.primary,

    fontSize: 15,
    fontWeight: "700",

    marginTop: 2,
  },

  requestDescription: {
    color: colors.text,

    fontSize: 16,
    lineHeight: 23,

    fontWeight: "700",

    marginTop: spacing.xl,
  },

  divider: {
    height: 1,

    backgroundColor: colors.border,

    marginVertical: spacing.xl,
  },

  summaryRow: {
    flexDirection: "row",
    alignItems: "flex-start",
  },

  summaryRowCopy: {
    flex: 1,

    marginLeft: spacing.md,
  },

  summaryLabel: {
    color: colors.textMuted,

    fontSize: 11,
  },

  summaryValue: {
    color: colors.text,

    fontSize: 14,
    fontWeight: "600",

    marginTop: 3,
  },

  summaryGap: {
    height: spacing.lg,
  },

  title: {
    color: colors.text,

    fontSize: 28,
    fontWeight: "800",
  },

  description: {
    color: colors.textSecondary,

    fontSize: 15,
    lineHeight: 22,

    marginTop: spacing.sm,

    maxWidth: 620,
  },

  formCard: {
    marginTop: spacing.xxl,

    padding: spacing.xl,
  },

  fieldRow: {
    flexDirection: "row",

    gap: spacing.lg,
  },

  fieldRowMobile: {
    flexDirection: "column",

    gap: 0,
  },

  field: {
    flex: 1,
  },

  fieldMobile: {
    marginTop: spacing.lg,
  },

  messageField: {
    marginTop: spacing.xl,
  },

  counter: {
    textAlign: "right",

    color: colors.textMuted,

    fontSize: 12,

    marginTop: spacing.xs,
  },

  action: {
    marginTop: spacing.xxl,
  },

  actionDesktop: {
    flexDirection: "row",

    justifyContent: "flex-end",
  },

  actionButton: {
    width: "100%",
  },

  actionButtonDesktop: {
    width: 220,
  },

  errorBox: {
    flexDirection: "row",

    marginTop: spacing.xxl,

    padding: spacing.md,

    backgroundColor: "#FEF2F2",

    borderRadius: radius.md,

    borderWidth: 1,

    borderColor: "#FECACA",
  },

  availabilityNotice: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginTop: spacing.xl,
    padding: spacing.md,
    backgroundColor: "#FFF7ED",
    borderWidth: 1,
    borderColor: "#FED7AA",
    borderRadius: radius.md,
  },

  availabilityNoticeText: {
    flex: 1,
    marginLeft: spacing.sm,
    color: "#9A3412",
    fontSize: 13,
    lineHeight: 19,
  },

  errorText: {
    color: "#B91C1C",

    fontSize: 14,
    lineHeight: 20,
  },
  errorContent: {
    flex: 1,
    marginLeft: spacing.sm,
  },
  manageOffersButton: {
    alignSelf: "flex-start",
    marginTop: spacing.sm,
  },

  missingText: {
    color: colors.textSecondary,

    fontSize: 15,
  },
});
