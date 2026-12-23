// O tema segue o sistema (script em index.html) até a pessoa escolher aqui.
function toggle() {
  const theme =
    document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = theme;
  localStorage.setItem("campus-tema", theme);
}
export function ThemeButton() {
  return (
    <button
      type="button"
      className="theme"
      onClick={toggle}
      aria-label="Alternar entre tema claro e escuro"
      title="Alternar entre tema claro e escuro"
    />
  );
}
