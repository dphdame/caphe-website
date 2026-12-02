(function () {
  'use strict';

  var STUDY = Object.freeze({
    author: 'Victoria Cholette',
    date: 'October 2026',
    title: 'County Public Health Expenditures, Exposure Horizons, and Mortality in California, 2003–2023',
    status: 'working paper',
    period: '2003–2019',
    countyYears: 943,
    counties: 57,
    spendingUnit: 10,
    perResidentUnit: 100000,
    point: 2.38,
    lower: 0.86,
    upper: 3.90
  });

  var MAX_ADDITIONAL_SPENDING_PER_RESIDENT = 100;

  var CONTEXT = Object.freeze({
    preventableComposite: Object.freeze({ point: 2.84 }),
    heartDisease: Object.freeze({ point: 1.15 }),
    crossCountyChange: Object.freeze({ point: 4.32, unadjustedP: 0.0052, adjustedP: 0.0674, period: '2003–2016', spendingUnit: 10, perResidentUnit: 100000 }),
    emergencyPeriod: Object.freeze({ point: 2.47, period: '2020–2023' })
  });

  var EXCLUDED_COUNTIES = Object.freeze(['San Francisco']);

  function toFiniteNumber(value) {
    if (typeof value === 'number') {
      return isFinite(value) ? value : null;
    }
    if (typeof value !== 'string') {
      return null;
    }
    var trimmed = value.trim();
    if (trimmed === '') {
      return null;
    }
    if (!/^(?:\d{1,3}(?:,\d{3})+|\d+)$/.test(trimmed)) {
      return null;
    }
    var digits = trimmed.replace(/,/g, '');
    if (!/^[0-9]+$/.test(digits)) {
      return null;
    }
    var parsed = Number(digits);
    if (!isFinite(parsed) || !Number.isSafeInteger(parsed)) {
      return null;
    }
    return parsed;
  }

  function validateSpending(raw) {
    if (typeof raw !== 'string') {
      if (typeof raw === 'number' && Number.isSafeInteger(raw) && raw > 0) {
        return Object.freeze({ valid: true, value: raw });
      }
      return Object.freeze({ valid: false, reason: 'Enter a positive whole-dollar total additional annual spending amount.' });
    }
    var trimmed = raw.trim();
    if (trimmed === '') {
      return Object.freeze({ valid: false, reason: 'Enter a total additional annual spending amount in whole dollars.' });
    }
    if (/[eE]|\+|-|\./.test(trimmed)) {
      return Object.freeze({ valid: false, reason: 'Enter a positive whole-dollar amount without decimals, signs, or exponents.' });
    }
    var value = toFiniteNumber(trimmed);
    if (value === null) {
      return Object.freeze({ valid: false, reason: 'Enter a well-formed whole-dollar amount. Commas are allowed only between groups of three digits.' });
    }
    if (value <= 0) {
      return Object.freeze({ valid: false, reason: 'Enter an amount greater than zero.' });
    }
    return Object.freeze({ valid: true, value: value });
  }

  function validateCounty(name) {
    if (typeof name !== 'string' || name.trim() === '') {
      return Object.freeze({ valid: false, reason: 'Choose a California county from the study sample.' });
    }
    var trimmed = name.trim();
    if (EXCLUDED_COUNTIES.indexOf(trimmed) !== -1) {
      return Object.freeze({ valid: false, reason: 'That county is not part of the study sample.' });
    }
    return Object.freeze({ valid: true, value: trimmed });
  }

  function validatePopulation(value) {
    if (!Number.isSafeInteger(value) || value <= 0) {
      return Object.freeze({ valid: false, reason: 'The county population is unavailable.' });
    }
    return Object.freeze({ valid: true, value: value });
  }

  function rateDifference(spending, population, perHundredThousand) {
    return (spending / population / STUDY.spendingUnit) * perHundredThousand;
  }

  function countDifference(rate, population) {
    return (rate * population) / STUDY.perResidentUnit;
  }

  function computeAssociation(spending, population) {
    if (!Number.isSafeInteger(spending) || spending <= 0) {
      return Object.freeze({ ok: false, reason: 'invalid-spending' });
    }
    var popCheck = validatePopulation(population);
    if (!popCheck.valid) {
      return Object.freeze({ ok: false, reason: 'unavailable-population' });
    }
    var maximumSpending = MAX_ADDITIONAL_SPENDING_PER_RESIDENT * population;
    if (spending > maximumSpending) {
      return Object.freeze({ ok: false, reason: 'spending-above-scenario-limit', maximumSpending: maximumSpending });
    }
    var pointRate = rateDifference(spending, population, STUDY.point);
    var lowerRate = rateDifference(spending, population, STUDY.lower);
    var upperRate = rateDifference(spending, population, STUDY.upper);
    return Object.freeze({
      ok: true,
      population: population,
      spending: spending,
      spendingPerResident: spending / population,
      perHundredThousand: Object.freeze({ point: pointRate, lower: lowerRate, upper: upperRate }),
      count: Object.freeze({
        point: countDifference(pointRate, population),
        lower: countDifference(lowerRate, population),
        upper: countDifference(upperRate, population)
      })
    });
  }

  function formatRate(value) {
    return Math.abs(value).toFixed(2);
  }

  function formatCount(value) {
    return Math.abs(value).toFixed(1);
  }

  function formatPopulation(value) {
    return Number(value).toLocaleString('en-US');
  }

  function renderResult(container, result, countyName) {
    container.textContent = '';
    if (!result || result.ok !== true) {
      return;
    }
    var heading = document.createElement('h3');
    heading.textContent = 'Illustrative annual historical association for ' + countyName;
    container.appendChild(heading);

    var list = document.createElement('ul');
    function addItem(text) {
      var item = document.createElement('li');
      item.textContent = text;
      list.appendChild(item);
    }
    addItem('Input population ' + formatPopulation(result.population) + ' residents');
    addItem('Spending per resident about $' + result.spendingPerResident.toFixed(2) + ' per year');
    addItem('Mortality-rate difference about ' + formatRate(result.perHundredThousand.point) + ' fewer deaths per 100,000 residents annually');
    addItem('95 percent confidence interval from ' + formatRate(result.perHundredThousand.lower) + ' to ' + formatRate(result.perHundredThousand.upper) + ' fewer deaths per 100,000 residents annually');
    addItem('Illustrative annual count about ' + formatCount(result.count.point) + ' fewer deaths');
    addItem('95 percent confidence interval from ' + formatCount(result.count.lower) + ' to ' + formatCount(result.count.upper) + ' fewer deaths');
    container.appendChild(list);

    var note = document.createElement('p');
    note.textContent = 'Local decisions require program-specific evidence.';
    container.appendChild(note);
  }

  function setIdleMessage(messageEl) {
    messageEl.textContent = '';
  }

  function showMessage(messageEl, text) {
    messageEl.textContent = text;
  }

  function clearResult(resultEl) {
    resultEl.textContent = '';
  }

  function populateSelect(select, counties) {
    select.textContent = '';
    var placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Choose a county';
    select.appendChild(placeholder);
    var names = Object.keys(counties).sort(function (a, b) {
      return a.localeCompare(b);
    });
    names.forEach(function (name) {
      if (EXCLUDED_COUNTIES.indexOf(name) !== -1) {
        return;
      }
      var data = counties[name];
      if (!data || !Number.isSafeInteger(data.population) || data.population <= 0) {
        return;
      }
      var option = document.createElement('option');
      option.value = name;
      option.textContent = name;
      select.appendChild(option);
    });
  }

  function normalizeCounties(raw) {
    if (!raw || typeof raw !== 'object') {
      return null;
    }
    var result = Object.create(null);
    Object.keys(raw).forEach(function (name) {
      var entry = raw[name];
      if (entry && typeof entry === 'object') {
        var pop = entry.population;
        if (typeof pop === 'number' && Number.isSafeInteger(pop) && pop > 0) {
          result[name] = Object.freeze({ state: entry.state || 'CA', population: pop });
        }
      }
    });
    return Object.freeze(result);
  }

  function init() {
    if (typeof document === 'undefined') {
      return;
    }
    var form = document.getElementById('lha-form');
    var select = document.getElementById('lha-county');
    var input = document.getElementById('lha-spending');
    var messageEl = document.getElementById('lha-message');
    var resultEl = document.getElementById('lha-result');
    if (!form || !select || !input || !messageEl || !resultEl) {
      return;
    }

    var submitButton = form.querySelector('button[type="submit"]');
    var counties = null;
    var ready = false;

    function handleEdit() {
      clearResult(resultEl);
      setIdleMessage(messageEl);
    }

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      if (!ready || !counties) {
        clearResult(resultEl);
        showMessage(messageEl, 'County population data are unavailable right now. Please try again later.');
        return;
      }
      var countyName = select.value;
      var countyCheck = validateCounty(countyName);
      if (!countyCheck.valid) {
        clearResult(resultEl);
        showMessage(messageEl, countyCheck.reason);
        return;
      }
      var entry = counties[countyCheck.value];
      var popCheck = validatePopulation(entry && entry.population);
      if (!popCheck.valid) {
        clearResult(resultEl);
        showMessage(messageEl, 'County population data are unavailable for this county.');
        return;
      }
      var spendCheck = validateSpending(input.value);
      if (!spendCheck.valid) {
        clearResult(resultEl);
        showMessage(messageEl, spendCheck.reason);
        return;
      }
      var result = computeAssociation(spendCheck.value, popCheck.value);
      if (!result.ok) {
        clearResult(resultEl);
        if (result.reason === 'spending-above-scenario-limit' && Number.isSafeInteger(result.maximumSpending)) {
          showMessage(messageEl, 'Additional annual spending is limited to $' + MAX_ADDITIONAL_SPENDING_PER_RESIDENT + ' per resident, up to $' + formatPopulation(result.maximumSpending) + ' for this county.');
        } else {
          showMessage(messageEl, 'Results are unavailable for this entry.');
        }
        return;
      }
      setIdleMessage(messageEl);
      renderResult(resultEl, result, countyCheck.value);
    });

    select.addEventListener('change', handleEdit);
    input.addEventListener('input', handleEdit);

    fetch('/data/california_counties.json', { credentials: 'omit' })
      .then(function (response) {
        if (!response.ok) {
          throw new Error('population fetch failed');
        }
        return response.json();
      })
      .then(function (raw) {
        var normalized = normalizeCounties(raw);
        if (!normalized || Object.keys(normalized).length === 0) {
          throw new Error('population data empty');
        }
        counties = normalized;
        populateSelect(select, counties);
        select.disabled = false;
        submitButton.disabled = false;
        ready = true;
        showMessage(messageEl, 'County populations loaded. Choose a county and enter an amount.');
      })
      .catch(function () {
        select.disabled = true;
        submitButton.disabled = true;
        showMessage(messageEl, 'County population data are unavailable right now. Please try again later.');
      });
  }

  var api = Object.freeze({
    STUDY: STUDY,
    CONTEXT: CONTEXT,
    EXCLUDED_COUNTIES: EXCLUDED_COUNTIES,
    validateSpending: validateSpending,
    validateCounty: validateCounty,
    validatePopulation: validatePopulation,
    rateDifference: rateDifference,
    countDifference: countDifference,
    computeAssociation: computeAssociation,
    normalizeCounties: normalizeCounties
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  }
})();
