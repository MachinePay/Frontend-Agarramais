import { useEffect, useRef, useState } from "react";

// <input> que mostra a digitação na hora, mas só avisa a tela (onChange) quando
// a pessoa pausa ou sai do campo. Para telas grandes (Dashboard), onde cada
// onChange redesenha tudo e a digitação ficava travando.
// Uso igual a um <input>: value + onChange((e) => ... e.target.value ...).
export function CampoAdiado({ value, onChange, onBlur, atraso = 200, ...props }) {
  const [local, setLocal] = useState(value ?? "");
  const [anterior, setAnterior] = useState(value);
  const [pendente, setPendente] = useState(false);
  const timer = useRef(null);
  const onChangeAtual = useRef(onChange);

  useEffect(() => {
    onChangeAtual.current = onChange;
  });
  useEffect(() => () => clearTimeout(timer.current), []);

  // Valor mudou por fora (ex.: o formulário foi limpo): acompanha
  if (value !== anterior) {
    setAnterior(value);
    if (!pendente) setLocal(value ?? "");
  }

  const enviar = (valor) => {
    clearTimeout(timer.current);
    timer.current = null;
    setPendente(false);
    onChangeAtual.current?.({ target: { value: valor } });
  };

  return (
    <input
      {...props}
      value={local}
      onChange={(e) => {
        const valor = e.target.value;
        setLocal(valor);
        setPendente(true);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => enviar(valor), atraso);
      }}
      onBlur={(e) => {
        if (pendente) enviar(e.target.value);
        onBlur?.(e);
      }}
    />
  );
}

export default CampoAdiado;
