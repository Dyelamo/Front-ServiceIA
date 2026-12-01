import { api } from "../../../core/api/client";

export const fetchProviderBalance = async () => {
  const { data } = await api.get("/prestadores/mi-saldo");
  return data;
};

export const fetchProviderRecharges = async () => {
  const { data } = await api.get("/pagos/wompi/recargas");
  return Array.isArray(data) ? data : [];
};

export const createWompiRecharge = async ({ monto, redirectUrl = null }) => {
  const payload = { monto: Number(monto) };
  if (redirectUrl) {
    payload.redirect_url = redirectUrl;
  }
  const { data } = await api.post("/pagos/wompi/recargas", payload);
  return data;
};
