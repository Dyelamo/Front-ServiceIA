import React, { useState } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";

import { api } from "../../../core/api/client";
import { getApiErrorMessage } from "../../../core/errors/error-message";
import { Button, Card, Input } from "../../../shared/ui";
import { colors, spacing } from "../../../theme";
import { formatCOP } from "../../../utils";

const STATUS_LABELS = {
  aprobada: "Aprobada",
  pendiente: "Pendiente en Wompi",
  rechazada: "Rechazada",
  anulada: "Anulada",
  error: "Error en Wompi",
};

export default function WompiTestPanel() {
  const [amount, setAmount] = useState("10000");
  const [reference, setReference] = useState("");
  const [transactionId, setTransactionId] = useState("");
  const [recharge, setRecharge] = useState(null);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");

  async function createRecharge() {
    setPending("checkout");
    setError("");
    try {
      const { data } = await api.post("/pagos/wompi/recargas", {
        monto: Number(amount),
        solo_pruebas: true,
      });
      if (!data.checkout_url?.startsWith("https://checkout.wompi.co/")) {
        throw new Error("La URL de Wompi no es válida.");
      }
      setReference(data.referencia);
      setRecharge(data);
      setTransactionId("");
    } catch (err) {
      setError(getApiErrorMessage(err, "No pudimos crear la recarga de pruebas."));
    } finally {
      setPending("");
    }
  }

  async function verify() {
    setPending("verify");
    setError("");
    setRecharge(null);
    try {
      const { data } = await api.post(
        `/pagos/wompi/recargas/${encodeURIComponent(reference.trim())}/verificar-prueba`,
        { transaccion_id: transactionId.trim() },
        { timeout: 15_000 },
      );
      setRecharge(data);
    } catch (err) {
      setError(getApiErrorMessage(err, "No pudimos verificar la recarga de pruebas."));
    } finally {
      setPending("");
    }
  }

  return (
    <Card variant="outlined" style={styles.card}>
      <Text style={styles.title}>Recargas de prueba · Wompi Sandbox</Text>
      <Input
        label="Monto de prueba (COP)"
        value={amount}
        onChangeText={(text) => setAmount(text.replace(/[^0-9]/g, ""))}
        keyboardType="number-pad"
        maxLength={9}
        editable={!pending}
      />
      <Button
        size="sm"
        variant="outline"
        loading={pending === "checkout"}
        disabled={Boolean(pending) || Number(amount) < 10000}
        onPress={createRecharge}>
        Crear recarga de prueba
      </Button>
      {recharge?.estado === "pendiente" &&
      recharge.checkout_url?.startsWith("https://checkout.wompi.co/") ? (
        <Button
          size="sm"
          variant="outline"
          onPress={() =>
            Linking.openURL(recharge.checkout_url).catch(() =>
              setError("No pudimos abrir el checkout de pruebas."),
            )
          }>
          Abrir checkout de prueba
        </Button>
      ) : null}
      <Text style={styles.help}>
        Después de pagar en Sandbox, pega el ID que muestra Wompi. Si Wompi te redirige, usa el
        valor del parámetro id.
      </Text>
      <Input
        label="Referencia de la recarga"
        value={reference}
        onChangeText={setReference}
        autoCapitalize="none"
        editable={!pending}
      />
      <Input
        label="ID de transacción Wompi"
        value={transactionId}
        onChangeText={setTransactionId}
        autoCapitalize="none"
        editable={!pending}
      />
      <Button
        size="sm"
        loading={pending === "verify"}
        disabled={Boolean(pending) || !reference.trim() || !transactionId.trim()}
        onPress={verify}>
        Verificar pago de prueba
      </Button>
      {recharge ? (
        <View style={styles.result} accessibilityLiveRegion="polite">
          <Text style={styles.help}>
            Estado · {STATUS_LABELS[recharge.estado] || recharge.estado}
          </Text>
          {recharge.saldo_acreditado ? (
            <Text style={styles.help}>Recarga acreditada · {formatCOP(recharge.monto)}</Text>
          ) : null}
        </View>
      ) : null}
      {error ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md, padding: spacing.lg, marginBottom: spacing.xl },
  title: { color: colors.text, fontSize: 17, fontWeight: "700" },
  help: { color: colors.textSecondary, fontSize: 14 },
  result: { gap: spacing.xs },
  error: { color: colors.error, fontSize: 14 },
});
