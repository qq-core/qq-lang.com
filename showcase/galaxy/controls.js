const speed = document.getElementById('speed')
speed.oninput = () => {
  speed.nextElementSibling.value = speed.value+'×'
  qq.rate(speed.valueAsNumber)
}
